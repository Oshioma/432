import { addAsset } from './assets';
import { idb } from '../store/db';
import type { PadSound } from '../core/padSounds';
import type { SynthParams } from '../core/types';

const loading = new Map<string, Promise<void>>();

/**
 * Built-in recordings ship as files (public/samples/recorded, public/samples/recorded-keys). The first time one is
 * needed it is fetched once and stored like any sample — same content-hash id — so it plays offline, exports, and
 * syncs with the project.
 */
function ensureAsset(id: string, file: string, name: string): Promise<void> {
  let p = loading.get(id);
  if (!p) {
    p = (async () => {
      if (await idb.assetMeta(id)) return;
      const r = await fetch(file);
      if (!r.ok) throw new Error(`Couldn't load “${name}” (${r.status})`);
      const meta = await addAsset(await r.blob(), `${name}.flac`);
      if (meta.id !== id) throw new Error(`“${name}” didn't match its checksum`);
    })();
    loading.set(id, p);
    p.catch(() => loading.delete(id));
  }
  return p;
}

export function ensureSoundAudio(s: PadSound): Promise<void> {
  const id = s.pad?.assetId;
  if (!s.file || !id) return Promise.resolve();
  return ensureAsset(id, s.file, s.name);
}

/** Every zone of a recorded Bass/Keys instrument (about 1–3 MB in all, fetched in parallel). */
export async function ensureSynthAudio(p: SynthParams): Promise<void> {
  const zones = p.sample?.zones ?? [];
  await Promise.all(zones.map((z) => (z.file ? ensureAsset(z.assetId, z.file, `${p.preset} ${z.note}`) : null)));
}
