import { migrateProject } from '../core/migrate';
import { createStore } from '../lib/createStore';
import { supabase, AUDIO_BUCKET } from './supabase';
import { deviceId, idb, referencedAssets, type SyncMeta } from '../store/db';
import { onProjectSaved, projectStore, setOpenProject, saveNow } from '../store/projectStore';
import { sha256Hex } from '../lib/hash';
import { clearAllDrafts } from '../lib/draft';
import { uuid } from '../core/ids';
import type { Project } from '../core/types';

export type BackupState = 'local' | 'queued' | 'backing-up' | 'backed-up' | 'failed' | 'conflict' | 'other-account';
export interface CloudProject { id: string; name: string; revision: number; updated_at: string; device_id: string | null }
export interface SyncState {
  user: { id: string; email: string } | null;
  online: boolean;
  status: Record<string, { state: BackupState; error?: string | null }>;
  cloudList: CloudProject[];
  authReady: boolean;
}
export const syncStore = createStore<SyncState>({
  user: null, online: typeof navigator === 'undefined' ? true : navigator.onLine, status: {}, cloudList: [], authReady: false,
});

export const STATE_LABEL: Record<BackupState, string> = {
  local: 'Saved locally',
  queued: 'Saved locally · backup waiting',
  'backing-up': 'Backing up…',
  'backed-up': 'Saved to cloud',
  failed: 'Backup needs attention',
  conflict: 'Backup needs attention · two versions',
  'other-account': 'Saved locally',
};

const running = new Set<string>();
const rerun = new Set<string>();
const timers = new Map<string, number>();
let retryTimer: number | null = null;

function uidOrNull() { return syncStore.get().user?.id ?? null; }

async function computeState(m: SyncMeta): Promise<{ state: BackupState; error?: string | null }> {
  const u = uidOrNull();
  if (!u || !m.cloudOwner) return { state: 'local' };
  if (m.cloudOwner !== u) return { state: 'other-account' };
  if (m.conflict) return { state: 'conflict' };
  if (running.has(m.projectId)) return { state: 'backing-up' };
  if (m.lastError) return { state: 'failed', error: m.lastError };
  if (m.syncedRev >= m.localRev) return { state: 'backed-up' };
  return { state: syncStore.get().online ? 'backing-up' : 'queued' };
}

export async function refreshStatus(projectId: string) {
  const m = await idb.getSync(projectId);
  const s = await computeState(m);
  syncStore.set((st) => ({ status: { ...st.status, [projectId]: s } }));
}
async function refreshAll() { for (const m of await idb.allSync()) await refreshStatus(m.projectId); }

function scheduleBackup(projectId: string, delay = 1200) {
  const t = timers.get(projectId);
  if (t) clearTimeout(t);
  timers.set(projectId, window.setTimeout(() => { timers.delete(projectId); void backupProject(projectId); }, delay));
}

/** storage uploads made by this tab (each original is uploaded at most once per account) */
export const uploadStats = { count: 0, bytes: 0 };

export async function uploadAsset(userId: string, assetId: string) {
  if (await idb.isUploaded(userId, assetId)) return;
  const a = await idb.getAsset(assetId);
  if (!a) throw new Error('An audio file is missing on this device');
  const path = `${userId}/${assetId}`;
  uploadStats.count++; uploadStats.bytes += a.size;
  const { error } = await supabase!.storage.from(AUDIO_BUCKET).upload(path, a.blob, { contentType: a.mime || 'application/octet-stream', upsert: false });
  if (error && !/exist|duplicate/i.test(error.message)) throw new Error(`Audio upload failed: ${error.message}`);
  const { error: e2 } = await supabase!.from('audio_assets').upsert(
    { owner: userId, id: assetId, name: a.name, mime: a.mime, size: a.size, duration: a.duration, sample_rate: a.sampleRate, channels: a.channels },
    { onConflict: 'owner,id', ignoreDuplicates: true },
  );
  if (e2) throw new Error(`Audio record failed: ${e2.message}`);
  await idb.markUploaded(userId, assetId);
}

/**
 * Back up one project: upload any originals not yet in storage (each once), then save the
 * arrangement with optimistic concurrency. The server refuses revisions with missing audio.
 */
export async function backupProject(projectId: string): Promise<void> {
  const user = syncStore.get().user;
  if (!supabase || !user) return;
  if (running.has(projectId)) { rerun.add(projectId); return; }
  // tabs of one browser share IndexedDB: back up one project in one tab at a time, so two tabs never race the
  // same base revision (which looked like a conflict "between two devices")
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks) { await locks.request(`432studio-backup:${projectId}`, () => backupLocked(projectId, user)); return; }
  await backupLocked(projectId, user);
}

/** same content apart from the edit time (key order ignored) */
function sameContent(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).filter((k) => k !== 'updatedAt').sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]))
    : v;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

async function backupLocked(projectId: string, user: { id: string }): Promise<void> {
  if (running.has(projectId)) { rerun.add(projectId); return; }
  const meta0 = await idb.getSync(projectId);
  if (meta0.cloudOwner !== user.id || meta0.conflict) { await refreshStatus(projectId); return; }
  if (!navigator.onLine) { await refreshStatus(projectId); return; }
  if (meta0.syncedRev >= meta0.localRev && meta0.cloudRev > 0 && !meta0.lastError) { await refreshStatus(projectId); return; }
  running.add(projectId);
  await refreshStatus(projectId);
  try {
    if (projectStore.get().project?.id === projectId) await saveNow();
    const project = await idb.getProject(projectId);
    if (!project) throw new Error('Project not found on this device');
    const meta = await idb.getSync(projectId);
    const revAtStart = meta.localRev;
    const assets = referencedAssets(project);
    for (const id of assets) await uploadAsset(user.id, id);
    let res = await rpcSave(project, meta.cloudRev, assets);
    if (res.status === 'missing_assets') {
      // local "uploaded" marks were stale (e.g. objects removed); upload again once
      for (const id of res.missing as string[]) { await idb.markUploadedClear(user.id, id); await uploadAsset(user.id, id); }
      res = await rpcSave(project, meta.cloudRev, assets);
    }
    // A "conflict" whose cloud copy was written by this same browser (another tab; shared device id and storage)
    // or that holds identical content is not a real conflict: continue on top of that revision.
    const me = await deviceId();
    for (let i = 0; i < 3 && res.status === 'conflict' && (res.device_id === me || sameContent(res.data, project)); i++) {
      if (sameContent(res.data, project)) { res = { status: 'ok', revision: res.revision }; break; }
      res = await rpcSave(project, res.revision, assets);
    }
    const m = await idb.getSync(projectId);
    if (res.status === 'ok') {
      m.cloudRev = res.revision;
      m.syncedRev = Math.max(m.syncedRev, revAtStart);
      m.lastError = null;
    } else if (res.status === 'conflict') {
      m.conflict = { revision: res.revision, data: res.data, updatedAt: res.updated_at, device: res.device_id };
      m.lastError = null;
    } else {
      m.lastError = 'Some audio files are not available in cloud storage yet';
    }
    await idb.putSync(m);
  } catch (e) {
    const m = await idb.getSync(projectId);
    m.lastError = navigator.onLine ? (e as Error).message || 'Backup failed' : null;
    await idb.putSync(m);
    scheduleRetry();
  } finally {
    running.delete(projectId);
    await refreshStatus(projectId);
    if (rerun.delete(projectId)) scheduleBackup(projectId, 300);
    else {
      const m = await idb.getSync(projectId);
      if (m.localRev > m.syncedRev && !m.lastError && !m.conflict && navigator.onLine) scheduleBackup(projectId, 300);
    }
  }
}

async function rpcSave(p: Project, base: number, assets: string[]): Promise<any> {
  const { data, error } = await supabase!.rpc('save_project', {
    p_id: p.id, p_name: p.name, p_data: p, p_base_revision: base, p_asset_ids: assets, p_device: await deviceId(),
  });
  if (error) throw new Error(error.message);
  return data;
}

function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = window.setTimeout(() => { retryTimer = null; void retryAll(); }, 15000);
}

/** Retry everything queued or failed (also runs when the connection returns). */
export async function retryAll() {
  const u = uidOrNull();
  if (!u || !navigator.onLine) return;
  for (const m of await idb.allSync()) {
    if (m.cloudOwner !== u || m.conflict) continue;
    if (m.lastError || m.localRev > m.syncedRev || m.cloudRev === 0) {
      if (m.lastError) { m.lastError = null; await idb.putSync(m); }
      void backupProject(m.projectId);
    }
  }
}

export async function retry(projectId: string) {
  const m = await idb.getSync(projectId);
  m.lastError = null;
  await idb.putSync(m);
  await backupProject(projectId);
}

/** Turn on cloud backup for local projects (e.g. guest work after signing in). */
export async function enableBackup(projectIds: string[]) {
  const u = uidOrNull();
  if (!u) return;
  for (const id of projectIds) {
    const m = await idb.getSync(id);
    if (m.cloudOwner && m.cloudOwner !== u) continue;
    m.cloudOwner = u;
    m.lastError = null;
    await idb.putSync(m);
    void backupProject(id);
  }
}

/**
 * Signed in: every song on this device backs up (songs made signed out join the account; songs that belong to
 * another account stay as they are). Runs at sign-in and when the app starts signed in.
 */
export async function backUpAllSongs() {
  if (!uidOrNull()) return 0;
  const ids = (await localProjectsNotBackedUp()).map((p) => p.id);
  if (ids.length) await enableBackup(ids);
  return ids.length;
}

export async function localProjectsNotBackedUp(): Promise<Project[]> {
  const list = await idb.listProjects();
  const out: Project[] = [];
  for (const p of list) { const m = await idb.getSync(p.id); if (!m.cloudOwner) out.push(p); }
  return out;
}

export async function refreshCloudList(): Promise<CloudProject[]> {
  if (!supabase || !uidOrNull()) return [];
  const { data, error } = await supabase.from('projects').select('id,name,revision,updated_at,device_id').is('deleted_at', null).order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  syncStore.set({ cloudList: data as CloudProject[] });
  return data as CloudProject[];
}

export async function downloadAssets(projectId: string | null, userId: string, wanted?: string[]) {
  let ids = wanted;
  if (!ids) {
    const { data, error } = await supabase!.from('project_assets').select('asset_id').eq('project_id', projectId!);
    if (error) throw new Error(error.message);
    ids = (data ?? []).map((r: { asset_id: string }) => r.asset_id);
  }
  for (const id of ids) {
    if (await idb.hasAsset(id)) continue;
    const { data: row, error: e1 } = await supabase!.from('audio_assets').select('*').eq('id', id).maybeSingle();
    if (e1) throw new Error(e1.message);
    const { data: blob, error } = await supabase!.storage.from(AUDIO_BUCKET).download(`${userId}/${id}`);
    if (error || !blob) throw new Error(`Could not download audio: ${error?.message ?? 'missing'}`);
    const hash = await sha256Hex(blob);
    if (hash !== id) throw new Error('Downloaded audio failed its integrity check');
    await idb.putAsset({
      id, blob, name: row?.name ?? 'audio', mime: row?.mime ?? blob.type, size: blob.size, duration: row?.duration ?? 0,
      sampleRate: row?.sample_rate ?? 0, channels: row?.channels ?? 0, createdAt: Date.now(),
    });
    await idb.markUploaded(userId, id);
  }
}

/** Restore a cloud project (arrangement + all original audio) onto this device. */
export async function openFromCloud(projectId: string): Promise<Project> {
  const u = uidOrNull();
  if (!supabase || !u) throw new Error('Sign in to open cloud projects');
  const { data, error } = await supabase.from('projects').select('data,revision').eq('id', projectId).single();
  if (error) throw new Error(error.message);
  const project = migrateProject(data.data as Project);
  await downloadAssets(projectId, u, referencedAssets(project));
  await idb.putProject(project);
  const m = await idb.getSync(projectId);
  m.localRev += 1; m.syncedRev = m.localRev; m.cloudRev = data.revision; m.cloudOwner = u; m.conflict = null; m.lastError = null;
  await idb.putSync(m);
  await refreshStatus(projectId);
  return project;
}

/**
 * “Keep these songs offline”: copy songs that are only in your account onto this device (arrangement and every
 * audio file), without opening them. Once on the device they open with no connection, and keepSongsCurrent keeps
 * them up to date whenever you are online.
 */
export const keepState = createStore<{ running: boolean; done: number; total: number; failed: number; error: string | null }>({ running: false, done: 0, total: 0, failed: 0, error: null });
export const songsKept = new EventTarget(); // fires 'change' after a song lands on (or is refreshed on) this device

export async function keepSongsOffline(ids: string[]) {
  if (keepState.get().running || !ids.length) return;
  if (!supabase || !uidOrNull()) { keepState.set({ error: 'Sign in to copy songs from your account.' }); return; }
  if (!navigator.onLine) { keepState.set({ error: 'You are offline — connect to copy songs from your account.' }); return; }
  keepState.set({ running: true, done: 0, total: ids.length, failed: 0, error: null });
  let lastError: string | null = null;
  for (const id of ids) {
    try { await openFromCloud(id); songsKept.dispatchEvent(new Event('change')); }
    catch (e) { lastError = (e as Error).message; keepState.set({ failed: keepState.get().failed + 1 }); if (!navigator.onLine) break; }
    keepState.set({ done: keepState.get().done + 1 });
  }
  const { failed } = keepState.get();
  keepState.set({ running: false, error: failed ? `${failed} song${failed === 1 ? '' : 's'} didn't copy${lastError ? ` (${lastError})` : ''} — try again.` : null });
}

let keeping: Promise<number> | null = null;
/**
 * Bring this device's copies up to date with your account: any song here that changed on another device, and has
 * no unsaved changes of its own here, is refreshed (the open song is left to pull, which handles conflicts).
 * Runs at sign-in, on start and when the connection comes back.
 */
export function keepSongsCurrent(): Promise<number> {
  if (keeping) return keeping;
  keeping = (async () => {
    const u = uidOrNull();
    if (!supabase || !u || !navigator.onLine) return 0;
    let n = 0;
    try {
      const list = await refreshCloudList();
      const openId = projectStore.get().project?.id;
      for (const m of await idb.allSync()) {
        if (m.cloudOwner !== u || m.conflict || m.localRev !== m.syncedRev || m.projectId === openId) continue;
        const c = list.find((x) => x.id === m.projectId);
        if (!c || c.revision <= m.cloudRev) continue;
        try { await openFromCloud(m.projectId); n++; songsKept.dispatchEvent(new Event('change')); } catch { /* next time */ }
      }
    } catch { /* offline or signed out meanwhile */ }
    return n;
  })().finally(() => { keeping = null; });
  return keeping;
}

/** Check the cloud for a newer revision of a project; fast-forward or flag a conflict. */
export async function pull(projectId: string): Promise<'none' | 'updated' | 'conflict'> {
  const u = uidOrNull();
  if (!supabase || !u || !navigator.onLine) return 'none';
  const m = await idb.getSync(projectId);
  if (m.cloudOwner !== u || m.conflict) return 'none';
  const { data, error } = await supabase.from('projects').select('revision,data,updated_at,device_id').eq('id', projectId).maybeSingle();
  if (error || !data || data.revision <= m.cloudRev) return 'none';
  // written by this browser (another tab — local storage already has it or newer), or identical: nothing to pull
  const local = await idb.getProject(projectId);
  if (data.device_id === (await deviceId()) || (local && sameContent(data.data, local))) {
    if (m.localRev > m.syncedRev) scheduleBackup(projectId, 300);
    return 'none';
  }
  if (m.localRev > m.syncedRev) {
    m.conflict = { revision: data.revision, data: data.data, updatedAt: data.updated_at, device: data.device_id };
    await idb.putSync(m);
    await refreshStatus(projectId);
    return 'conflict';
  }
  const p = await openFromCloud(projectId);
  if (projectStore.get().project?.id === projectId) await setOpenProject(p);
  return 'updated';
}

export type ConflictChoice = 'this-device' | 'cloud' | 'both';
export async function resolveConflict(projectId: string, choice: ConflictChoice) {
  const u = uidOrNull();
  const m = await idb.getSync(projectId);
  if (!m.conflict || !u) return;
  const cloud = m.conflict;
  if (choice === 'this-device') {
    m.cloudRev = cloud.revision; m.conflict = null; m.lastError = null;
    m.localRev += 1;
    await idb.putSync(m);
    await backupProject(projectId);
    return;
  }
  if (choice === 'both') {
    const local = await idb.getProject(projectId);
    if (local) {
      const copy: Project = { ...structuredClone(local), id: uuid(), name: `${local.name} (this device)`, updatedAt: Date.now() };
      await idb.putProject(copy);
      const cm = await idb.getSync(copy.id);
      cm.localRev = 1; cm.syncedRev = 0; cm.cloudRev = 0; cm.cloudOwner = u;
      await idb.putSync(cm);
      void backupProject(copy.id);
    }
  }
  // take the cloud version for this project id
  await downloadAssets(projectId, u, referencedAssets(cloud.data));
  await idb.putProject(cloud.data);
  m.localRev += 1; m.syncedRev = m.localRev; m.cloudRev = cloud.revision; m.conflict = null; m.lastError = null;
  await idb.putSync(m);
  await refreshStatus(projectId);
  if (projectStore.get().project?.id === projectId) await setOpenProject(cloud.data);
}

export async function deleteCloudCopy(projectId: string) {
  if (!supabase) return;
  await supabase.from('projects').update({ deleted_at: new Date().toISOString() }).eq('id', projectId);
}

export async function signInWithEmail(email: string) {
  if (!supabase) throw new Error('Cloud backup is not configured for this deployment');
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin, shouldCreateUser: true } });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  await supabase?.auth.signOut();
  clearAllDrafts();
}

let started = false;
/** Clear stored "conflicts" that were not real: the cloud copy came from this browser, or matches the local copy. */
export async function healFalseConflicts(): Promise<number> {
  const me = await deviceId();
  let healed = 0;
  for (const m of await idb.allSync()) {
    if (!m.conflict) continue;
    const local = await idb.getProject(m.projectId);
    if (m.conflict.device !== me && !(local && sameContent(m.conflict.data, local))) continue;
    m.conflict = null;
    m.lastError = null;
    await idb.putSync(m);
    await refreshStatus(m.projectId);
    healed++;
    if (uidOrNull() && m.cloudOwner === uidOrNull()) scheduleBackup(m.projectId, 300);
  }
  return healed;
}

export async function startSync() {
  if (started) return;
  started = true;
  onProjectSaved((id) => {
    void (async () => {
      await refreshStatus(id);
      const m = await idb.getSync(id);
      const u = uidOrNull();
      if (u && m.cloudOwner === u) scheduleBackup(id);
    })();
  });
  window.addEventListener('online', () => { syncStore.set({ online: true }); void refreshAll(); void retryAll(); void keepSongsCurrent(); });
  window.addEventListener('offline', () => { syncStore.set({ online: false }); void refreshAll(); });
  window.addEventListener('focus', () => { const id = projectStore.get().project?.id; if (id) void pull(id); });
  window.setInterval(() => { const id = projectStore.get().project?.id; if (id && document.visibilityState === 'visible') void pull(id); }, 60000);
  if (!supabase) { syncStore.set({ authReady: true }); await refreshAll(); return; }
  const { data } = await supabase.auth.getSession();
  const setUser = (s: typeof data.session) => syncStore.set({ user: s?.user ? { id: s.user.id, email: s.user.email ?? '' } : null, authReady: true });
  setUser(data.session);
  await healFalseConflicts().catch(() => 0);
  supabase.auth.onAuthStateChange((_e, session) => {
    const prev = uidOrNull();
    setUser(session);
    if (session?.user && session.user.id !== prev) {
      void backUpAllSongs().then(() => refreshAll()); void retryAll(); void keepSongsCurrent();
      const id = projectStore.get().project?.id;
      if (id) void pull(id);
    }
    if (!session) { syncStore.set({ cloudList: [] }); void refreshAll(); }
  });
  await refreshAll();
  if (data.session) { void backUpAllSongs().then(() => refreshAll()); void retryAll(); void keepSongsCurrent(); }
}

export async function markNewProjectForCloud(projectId: string) {
  const u = uidOrNull();
  if (!u) return;
  const m = await idb.getSync(projectId);
  if (!m.cloudOwner) { m.cloudOwner = u; await idb.putSync(m); }
}

export interface RevisionManifest { revision: number; asset_ids: string[]; bpm: number | null; track_count: number; clip_count: number; schema_version: number; device_id: string | null; created_at: string }
/** Cloud revision manifests for a project, newest first (owner-only through RLS). */
export async function cloudRevisions(projectId: string, limit = 20): Promise<RevisionManifest[]> {
  if (!supabase || !syncStore.get().user) return [];
  const { data, error } = await supabase.from('project_revisions').select('revision,asset_ids,bpm,track_count,clip_count,schema_version,device_id,created_at')
    .eq('project_id', projectId).order('revision', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return data as RevisionManifest[];
}
