import { createStore } from '../lib/createStore';
import { idb } from '../store/db';
import { ensureAsset } from '../audio/recordedLoader';
import { soundCatalog, type SoundGroup } from '../core/soundCatalog';
import { keepStorage } from './offline';

/**
 * “Download sounds for offline”: fetch built-in recordings ahead of time so every sound plays with no connection.
 * Each file is stored exactly as when a sound is first picked (same content id, checked), so nothing is kept twice
 * and nothing changes for songs. Never automatic: the person chooses, after seeing the size.
 */
export interface DownloadState {
  have: Set<string>; // recording ids already on this device
  sizes: Record<string, number> | null; // bytes per served file
  running: string[] | null; // group keys being downloaded
  done: number; total: number; bytesDone: number; bytesTotal: number;
  failed: number; error: string | null; finished: boolean;
}
export const downloads = createStore<DownloadState>({ have: new Set(), sizes: null, running: null, done: 0, total: 0, bytesDone: 0, bytesTotal: 0, failed: 0, error: null, finished: false });

let catalog: SoundGroup[] | null = null;
export const groups = () => (catalog ??= soundCatalog());
let abort: AbortController | null = null;

export async function refreshDownloads() {
  const ids = new Set(await idb.assetIds());
  const have = new Set(groups().flatMap((g) => g.files).filter((f) => ids.has(f.id)).map((f) => f.id));
  downloads.set({ have });
  if (!downloads.get().sizes) {
    try { const r = await fetch('/sound-sizes.json'); if (r.ok) downloads.set({ sizes: await r.json() }); } catch { /* offline before first visit: sizes unknown */ }
  }
}

/** Unique files of these groups (a recording shared by two libraries counts once). */
export function filesOf(keys: string[]) {
  const m = new Map<string, SoundGroup['files'][number]>();
  for (const g of groups()) if (keys.includes(g.key)) for (const f of g.files) m.set(f.id, f);
  return [...m.values()];
}
export const bytesOf = (files: { file: string }[], sizes = downloads.get().sizes) => files.reduce((a, f) => a + (sizes?.[f.file] ?? 0), 0);

export async function downloadSounds(keys: string[]) {
  if (downloads.get().running) return;
  if (!navigator.onLine) { downloads.set({ error: 'You are offline — connect to the internet to download sounds.' }); return; }
  await refreshDownloads();
  const { have, sizes } = downloads.get();
  const todo = filesOf(keys).filter((f) => !have.has(f.id));
  const need = bytesOf(todo, sizes);
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.usage !== undefined && est.quota - est.usage < need * 1.3) {
      downloads.set({ error: `Not enough space on this device: these sounds need about ${mb(need)}, ${mb(est.quota - est.usage)} is free for the studio.` });
      return;
    }
  } catch { /* no estimate: try anyway */ }
  await keepStorage(); // ask the browser to keep songs and sounds when space runs low
  abort = new AbortController();
  const signal = abort.signal;
  downloads.set({ running: keys, done: 0, total: todo.length, bytesDone: 0, bytesTotal: need, failed: 0, error: null, finished: false });
  let next = 0;
  const worker = async () => {
    while (next < todo.length && !signal.aborted) {
      const f = todo[next++];
      try {
        await ensureAsset(f.id, f.file, f.name, { keep: false, signal });
        const h = new Set(downloads.get().have); h.add(f.id);
        downloads.set({ have: h, done: downloads.get().done + 1, bytesDone: downloads.get().bytesDone + (sizes?.[f.file] ?? 0) });
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        downloads.set({ failed: downloads.get().failed + 1, done: downloads.get().done + 1 });
        if (!navigator.onLine) { abort?.abort(); downloads.set({ error: 'The connection dropped — what was already downloaded is kept. Try again when you are back online.' }); return; }
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const { failed } = downloads.get();
  downloads.set({ running: null, finished: !signal.aborted, ...(failed && !downloads.get().error ? { error: `${failed} sound${failed === 1 ? '' : 's'} didn't download — try again to fetch the rest.` } : {}) });
  abort = null;
}

export function cancelDownload() { abort?.abort(); }

export const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`);
