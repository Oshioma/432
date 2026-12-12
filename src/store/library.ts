import { createStore } from '../lib/createStore';
import { idb, referencedAssets } from './db';
import { supabase } from '../cloud/supabase';
import { downloadAssets, syncStore, uploadAsset } from '../cloud/sync';
import type { DrumPad, KitInfo, Project } from '../core/types';
import { setUserKitSource } from '../core/kitEdits';
import type { FxValues } from '../core/effectPresets';

/**
 * The user's own drum kits and drum patterns (“My kits”, “My patterns”), Effects-tab presets (“My presets”), usable
 * in any project, and the folders of “My Tunes”.
 *
 * - Kept on this device in IndexedDB (works offline and signed out).
 * - Signed in, they sync to the account (table `library_items`, owner-only RLS), item by item: the newest change
 *   wins; a delete is stored as a tombstone (data null) so it reaches other devices too. A kit's samples upload once,
 *   like project audio. Same account rules as Custom sounds: items made signed out join the account at the next
 *   sign-in; items that came from an account leave this device on sign-out and never leak into another account.
 */
export interface SavedKit { pads: DrumPad[]; info: KitInfo }
/** One pattern row: the drum it was written for (matched by type, then name, then position when loading) */
export interface PatternRow { role: string | null; name: string; index: number; steps: number[] }
export interface SavedPattern { rows: PatternRow[]; swing?: number }
/** A folder in “My songs”: just the ids of the songs filed in it (a song sits in one folder, or none). */
export interface SongFolder { songs: string[] }
/** A preset of the Effects tab's eight knobs. */
export type SavedFxPreset = FxValues;
/** “My templates”: a whole song kept as a starting point — tracks, sounds, effects, mix, parts and audio. */
export interface SavedTemplate { project: Project }
/** A favourite sound: which library it is in and its key there (built-in or custom:<id>). */
export interface SavedFavourite { family: string; key: string }
export type LibKind = 'kit' | 'pattern' | 'folder' | 'fxpreset' | 'template' | 'favourite';
type LibData = SavedKit | SavedPattern | SongFolder | SavedFxPreset | SavedTemplate | SavedFavourite;
export interface LibItem<T = LibData> { id: string; kind: LibKind; name: string; data: T | null; stamp: number }

const KEY = 'library:v1';
interface Saved { owner: string | null; items: LibItem[] }

export const library = createStore<{ items: LibItem[]; loaded: boolean; syncing: boolean; error: string | null }>({ items: [], loaded: false, syncing: false, error: null });

let owner: string | null = null;
let started = false, lastSync = 0;
let syncing: Promise<void> | null = null;
const userId = () => syncStore.get().user?.id ?? null;

const persist = () => idb.kvSet(KEY, { owner, items: library.get().items } as Saved);

/** Live kits / patterns, by name. */
export const kits = (items = library.get().items) => items.filter((x): x is LibItem<SavedKit> & { data: SavedKit } => x.kind === 'kit' && !!x.data).sort((a, b) => a.name.localeCompare(b.name));
export const patterns = (items = library.get().items) => items.filter((x): x is LibItem<SavedPattern> & { data: SavedPattern } => x.kind === 'pattern' && !!x.data).sort((a, b) => a.name.localeCompare(b.name));
export const fxPresets = (items = library.get().items) => items.filter((x): x is LibItem<SavedFxPreset> & { data: SavedFxPreset } => x.kind === 'fxpreset' && !!x.data).sort((a, b) => a.name.localeCompare(b.name));
export const myTemplates = (items = library.get().items) => items.filter((x): x is LibItem<SavedTemplate> & { data: SavedTemplate } => x.kind === 'template' && !!x.data).sort((a, b) => a.name.localeCompare(b.name));
export const favourites = (items = library.get().items) => items.filter((x): x is LibItem<SavedFavourite> & { data: SavedFavourite } => x.kind === 'favourite' && !!x.data);
export const isFavourite = (family: string, key: string, items = library.get().items) => favourites(items).some((f) => f.data.family === family && f.data.key === key);
export const folders = (items = library.get().items) => items.filter((x): x is LibItem<SongFolder> & { data: SongFolder } => x.kind === 'folder' && !!x.data).sort((a, b) => a.name.localeCompare(b.name));
export const libItem = (id: string) => library.get().items.find((x) => x.id === id && x.data);

export async function loadLibrary() {
  if (started) return;
  started = true;
  const saved = await idb.kvGet<Saved>(KEY);
  owner = saved?.owner ?? null;
  library.set({ items: saved?.items ?? [], loaded: true });
  let prev = userId();
  syncStore.subscribe(() => {
    const u = userId();
    if (u === prev) return;
    prev = u;
    if (u) void syncLibrary(true); else void forget();
  });
  window.addEventListener('focus', () => void syncLibrary());
  window.setInterval(() => { if (document.visibilityState === 'visible') void syncLibrary(); }, 60000);
  if (syncStore.get().authReady && !userId() && owner) await forget();
  if (userId()) await syncLibrary(true);
}

async function forget() {
  if (!owner) return;
  owner = null;
  library.set({ items: [], error: null });
  await persist();
}

const assetsOf = (it: LibItem): string[] => !it.data ? []
  : it.kind === 'kit' ? [...new Set((it.data as SavedKit).pads.map((p) => p.assetId).filter((x): x is string => !!x))]
  : it.kind === 'template' ? referencedAssets((it.data as SavedTemplate).project)
  : [];

async function push(u: string, it: LibItem) {
  const assets = assetsOf(it);
  for (const a of assets) await uploadAsset(u, a);
  const { error } = await supabase!.from('library_items').upsert(
    { owner: u, id: it.id, kind: it.kind, name: it.name, data: it.data, asset_ids: assets, updated_at: new Date(it.stamp).toISOString() },
    { onConflict: 'owner,id' },
  );
  if (error) throw new Error(error.message);
}

/** Two-way merge with the account, item by item (newest wins). */
export function syncLibrary(force = false): Promise<void> {
  const u = userId();
  if (!supabase || !u || !navigator.onLine) return Promise.resolve();
  if (!force && Date.now() - lastSync < 15000) return syncing ?? Promise.resolve();
  if (syncing) return syncing;
  lastSync = Date.now();
  syncing = (async () => {
    library.set({ syncing: true });
    try {
      if (owner && owner !== u) library.set({ items: [] }); // another account's items: never upload them into this one
      owner = u;
      const { data, error } = await supabase!.from('library_items').select('id,kind,name,data,asset_ids,updated_at');
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as { id: string; kind: LibKind; name: string; data: LibData | null; asset_ids: string[]; updated_at: string }[];
      const local = new Map(library.get().items.map((x) => [x.id, x]));
      const merged = new Map(local);
      for (const r of rows) {
        const rStamp = Date.parse(r.updated_at), l = local.get(r.id);
        if (!l || rStamp > l.stamp) {
          if (r.asset_ids?.length && r.data) await downloadAssets(null, u, r.asset_ids);
          merged.set(r.id, { id: r.id, kind: r.kind, name: r.name, data: r.data, stamp: rStamp });
        }
      }
      for (const l of local.values()) {
        const r = rows.find((x) => x.id === l.id);
        if (!r || l.stamp > Date.parse(r.updated_at)) await push(u, l);
      }
      library.set({ items: [...merged.values()], error: null });
    } catch (e) {
      library.set({ error: `Your kits, patterns, templates and song folders didn't sync: ${(e as Error).message}` });
    } finally {
      await persist();
      library.set({ syncing: false });
      syncing = null;
    }
  })();
  return syncing;
}

async function change(it: LibItem) {
  const items = library.get().items.filter((x) => x.id !== it.id);
  const prev = library.get().items.find((x) => x.id === it.id);
  const next = { ...it, stamp: Math.max(Date.now(), (prev?.stamp ?? 0) + 1) };
  library.set({ items: [...items, next] });
  await persist();
  const u = userId();
  if (supabase && u && navigator.onLine) {
    try { owner = u; await push(u, next); library.set({ error: null }); }
    catch (e) { library.set({ error: `Saved on this device; it will sync later (${(e as Error).message})` }); }
  }
  return next;
}

const clean = (name: string, fallback: string) => name.trim().slice(0, 40) || fallback;

export async function saveKit(name: string, kit: SavedKit, id?: string) {
  return change({ id: id ?? crypto.randomUUID(), kind: 'kit', name: clean(name, 'My kit'), data: JSON.parse(JSON.stringify(kit)), stamp: 0 }) as Promise<LibItem<SavedKit>>;
}
export async function savePattern(name: string, pattern: SavedPattern, id?: string) {
  return change({ id: id ?? crypto.randomUUID(), kind: 'pattern', name: clean(name, 'My pattern'), data: JSON.parse(JSON.stringify(pattern)), stamp: 0 }) as Promise<LibItem<SavedPattern>>;
}
export async function saveFxPreset(name: string, values: SavedFxPreset, id?: string) {
  return change({ id: id ?? crypto.randomUUID(), kind: 'fxpreset', name: clean(name, 'My preset'), data: { ...values }, stamp: 0 }) as Promise<LibItem<SavedFxPreset>>;
}
export async function saveTemplate(name: string, project: Project, id?: string) {
  return change({ id: id ?? crypto.randomUUID(), kind: 'template', name: clean(name, 'My template'), data: { project: structuredClone(project) }, stamp: 0 }) as Promise<LibItem<SavedTemplate>>;
}
/** The same sound always has the same id, so starring it on two devices makes one favourite, not two. */
async function favouriteId(family: string, key: string) {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`favourite:${family}:${key}`)))].slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80; // a v5-style UUID
  const x = h.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
/** Star or unstar a sound. Unstarring leaves a tombstone so it un-stars on your other devices too. */
export async function toggleFavourite(family: string, key: string, name: string) {
  const id = await favouriteId(family, key);
  const on = isFavourite(family, key);
  return change({ id, kind: 'favourite', name: clean(name, 'Sound'), data: on ? null : { family, key }, stamp: 0 });
}
export async function saveFolder(name: string, songs: string[] = [], id?: string) {
  return change({ id: id ?? crypto.randomUUID(), kind: 'folder', name: clean(name, 'New folder'), data: { songs: [...new Set(songs)] }, stamp: 0 }) as Promise<LibItem<SongFolder>>;
}
/** File a song in a folder (null = back to “My songs”, no folder). It leaves any other folder it was in. */
export async function moveSong(songId: string, folderId: string | null) {
  for (const f of folders()) {
    const has = f.data.songs.includes(songId);
    if (f.id === folderId && !has) await change({ ...f, data: { songs: [...f.data.songs, songId] } });
    if (f.id !== folderId && has) await change({ ...f, data: { songs: f.data.songs.filter((x) => x !== songId) } });
  }
}
export async function renameItem(id: string, name: string) {
  const it = libItem(id);
  if (it) await change({ ...it, name: clean(name, it.name) });
}
export async function deleteItem(id: string) {
  const it = library.get().items.find((x) => x.id === id);
  if (it) await change({ ...it, data: null });
}

setUserKitSource((id) => { const it = libItem(id); return it && it.kind === 'kit' ? (it.data as SavedKit).pads : null; });
