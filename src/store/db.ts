import { openDB, type IDBPDatabase } from 'idb';
import type { AssetMeta, Project, StoredAsset } from '../core/types';

export interface SyncMeta {
  projectId: string;
  /** increments on every local edit */
  localRev: number;
  /** localRev that is known to be fully backed up (data + all audio) */
  syncedRev: number;
  /** server revision this device last saw / wrote */
  cloudRev: number;
  /** owner user id when cloud backup is enabled for this project */
  cloudOwner: string | null;
  lastError: string | null;
  conflict: null | { revision: number; data: Project; updatedAt: string; device: string | null };
}

interface Derived { key: string; sampleRate: number; channels: Float32Array[] }

let dbp: Promise<IDBPDatabase> | null = null;
export function db() {
  if (!dbp)
    dbp = openDB('432studio', 1, {
      upgrade(d) {
        d.createObjectStore('projects', { keyPath: 'id' });
        d.createObjectStore('assets', { keyPath: 'id' });
        d.createObjectStore('derived', { keyPath: 'key' });
        d.createObjectStore('sync', { keyPath: 'projectId' });
        d.createObjectStore('kv');
        d.createObjectStore('uploaded'); // key `${userId}|${assetId}` -> true
      },
    });
  return dbp;
}

export const idb = {
  async getProject(id: string): Promise<Project | undefined> { return (await db()).get('projects', id); },
  async putProject(p: Project) { await (await db()).put('projects', p); },
  async deleteProject(id: string) {
    const d = await db();
    await d.delete('projects', id);
    await d.delete('sync', id);
  },
  async listProjects(): Promise<Project[]> { return (await db()).getAll('projects'); },

  async getAsset(id: string): Promise<StoredAsset | undefined> { return (await db()).get('assets', id); },
  async assetIds(): Promise<string[]> { return (await (await db()).getAllKeys('assets')) as string[]; },
  async hasAsset(id: string) { return (await (await db()).getKey('assets', id)) !== undefined; },
  async putAsset(a: StoredAsset) { await (await db()).put('assets', a); },
  async assetMeta(id: string): Promise<AssetMeta | undefined> {
    const a = await idb.getAsset(id);
    if (!a) return undefined;
    const { blob: _b, ...meta } = a;
    return meta;
  },

  async getDerived(key: string): Promise<Derived | undefined> { return (await db()).get('derived', key); },
  async putDerived(d: Derived) { try { await (await db()).put('derived', d); } catch { /* quota: derived data is a cache */ } },

  async getSync(id: string): Promise<SyncMeta> {
    return (
      (await (await db()).get('sync', id)) ?? {
        projectId: id, localRev: 0, syncedRev: 0, cloudRev: 0, cloudOwner: null, lastError: null, conflict: null,
      }
    );
  },
  async putSync(m: SyncMeta) { await (await db()).put('sync', m); },
  async allSync(): Promise<SyncMeta[]> { return (await db()).getAll('sync'); },

  async kvGet<T>(k: string): Promise<T | undefined> { return (await db()).get('kv', k); },
  async kvSet(k: string, v: unknown) { await (await db()).put('kv', v, k); },

  async isUploaded(user: string, asset: string) { return !!(await (await db()).get('uploaded', `${user}|${asset}`)); },
  async markUploaded(user: string, asset: string) { await (await db()).put('uploaded', true, `${user}|${asset}`); },
  async markUploadedClear(user: string, asset: string) { await (await db()).delete('uploaded', `${user}|${asset}`); },
};

export async function deviceId(): Promise<string> {
  let id = await idb.kvGet<string>('deviceId');
  if (!id) { id = crypto.randomUUID(); await idb.kvSet('deviceId', id); }
  return id;
}

export function referencedAssets(p: Project): string[] {
  const s = new Set<string>();
  for (const c of p.clips) if (c.type === 'audio') { s.add(c.assetId); c.takes?.forEach((t) => s.add(t.assetId)); }
  for (const t of p.tracks) {
    if (t.sampler?.assetId) s.add(t.sampler.assetId);
    if (t.drums?.slicer?.assetId) s.add(t.drums.slicer.assetId);
    t.drums?.pads.forEach((pad) => pad.assetId && s.add(pad.assetId));
    Object.values(t.drums?.kitEdits ?? {}).forEach((pads) => pads.forEach((pad) => pad.assetId && s.add(pad.assetId))); // kept edits of other kits
    t.synth?.sample?.zones.forEach((z) => s.add(z.assetId));
    Object.values(t.synthEdits ?? {}).forEach((x) => x.sample?.zones.forEach((z) => s.add(z.assetId)));
  }
  return [...s];
}
