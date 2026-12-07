import { addAsset } from './assets';
import { idb } from '../store/db';
import type { PadSound } from '../core/padSounds';

const loading = new Map<string, Promise<void>>();

/**
 * Built-in recorded sounds ship as files (public/samples/recorded). The first preview or keep fetches the file once
 * and stores it like any sample — same content-hash id — so it plays offline, exports, and syncs with the project.
 */
export function ensureSoundAudio(s: PadSound): Promise<void> {
  const id = s.pad?.assetId;
  if (!s.file || !id) return Promise.resolve();
  let p = loading.get(id);
  if (!p) {
    p = (async () => {
      if (await idb.assetMeta(id)) return;
      const r = await fetch(s.file!);
      if (!r.ok) throw new Error(`Couldn't load “${s.name}” (${r.status})`);
      const meta = await addAsset(await r.blob(), `${s.name}.flac`);
      if (meta.id !== id) throw new Error(`“${s.name}” didn't match its checksum`);
    })();
    loading.set(id, p);
    p.catch(() => loading.delete(id));
  }
  return p;
}
