import { strFromU8, unzip } from 'fflate';
import { uid } from '../core/ids';
import type { DrumPad, KitInfo } from '../core/types';
import type { SourceTuning } from '../core/tuning';
import { addAsset } from '../audio/assets';

/**
 * Sample packs (.zip with pack.json at the root, see docs/SAMPLE_PACKS.md). Designed so an original
 * Zanzibar percussion pack — or any recorded kit — drops onto a drum track's pads in one step:
 *
 *   { "format": "432studio-pack", "name": "…", "author": "…", "provenance": "original", "license": "…",
 *     "pads": [ { "file": "conga-hi.wav", "name": "Conga Hi", "pitched": true, "rootNote": 64,
 *                 "sourceTuning": "432", "gain": 0.8 }, … ] }
 *
 * Pitched pads follow the project's 432 Hz grid through rootNote + sourceTuning (a 440-tuned recording
 * is corrected non-destructively); unpitched pads play exactly as recorded.
 */
export const PACK_FORMAT = '432studio-pack';

export interface PackPad { file: string; name?: string; pitched?: boolean; rootNote?: number; sourceTuning?: SourceTuning; gain?: number; start?: number; end?: number }
export interface PackManifest { format: typeof PACK_FORMAT; name: string; author?: string; provenance: KitInfo['provenance']; license?: string; source?: string; pads: PackPad[] }

const unzipAsync = (bytes: Uint8Array) =>
  new Promise<Record<string, Uint8Array>>((res, rej) => unzip(bytes, (e, d) => (e ? rej(new Error('The zip file could not be read.')) : res(d))));

/** Find pack.json at the root or one folder down (zips made by dragging a folder). */
function findManifest(entries: Record<string, Uint8Array>): { prefix: string; data: Uint8Array } | null {
  for (const k of Object.keys(entries)) {
    const m = /^(?:([^/]+\/))?pack\.json$/.exec(k);
    if (m) return { prefix: m[1] ?? '', data: entries[k] };
  }
  return null;
}

export async function isSamplePack(f: Blob): Promise<boolean> {
  try { return !!findManifest(await unzipAsync(new Uint8Array(await f.arrayBuffer()))); } catch { return false; }
}

const MIME: Record<string, string> = { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aif: 'audio/aiff', aiff: 'audio/aiff' };

export async function readSamplePack(f: Blob): Promise<{ kit: KitInfo; pads: DrumPad[]; warnings: string[] }> {
  const entries = await unzipAsync(new Uint8Array(await f.arrayBuffer()));
  const found = findManifest(entries);
  if (!found) throw new Error('Not a sample pack: pack.json is missing.');
  let m: PackManifest;
  try { m = JSON.parse(strFromU8(found.data)); } catch { throw new Error('pack.json is not valid JSON.'); }
  if (m.format !== PACK_FORMAT) throw new Error(`pack.json must have "format": "${PACK_FORMAT}".`);
  if (!['synthesized', 'original', 'licensed'].includes(m.provenance)) throw new Error('pack.json needs "provenance": "original", "licensed" or "synthesized".');
  if (m.provenance === 'licensed' && !m.license) throw new Error('A licensed pack must state its "license".');
  if (!Array.isArray(m.pads) || !m.pads.length) throw new Error('pack.json lists no pads.');
  const warnings: string[] = [];
  const pads: DrumPad[] = [];
  for (const pp of m.pads.slice(0, 16)) {
    const data = entries[found.prefix + pp.file] ?? entries[pp.file];
    if (!data) { warnings.push(`Pack file “${pp.file}” is missing`); continue; }
    const ext = pp.file.split('.').pop()!.toLowerCase();
    try {
      const meta = await addAsset(new Blob([data.slice().buffer as ArrayBuffer], { type: MIME[ext] ?? 'application/octet-stream' }), pp.file.split('/').pop()!);
      pads.push({
        id: uid('pad'), name: (pp.name ?? meta.name.replace(/\.[^.]+$/, '')).slice(0, 16), voice: 'sample',
        pitched: !!pp.pitched, rootNote: pp.rootNote ?? 60, tuneCents: 0, gain: pp.gain ?? 0.8, decay: 0.3,
        assetId: meta.id, sourceTuning: pp.sourceTuning ?? (pp.pitched ? 'unknown' : '432'), start: pp.start, end: pp.end,
      });
    } catch { warnings.push(`“${pp.file}” could not be decoded (unsupported or corrupt audio)`); }
  }
  if (!pads.length) throw new Error('None of the pack’s audio files could be loaded.');
  return { kit: { name: m.name, provenance: m.provenance, author: m.author, license: m.license, source: m.source }, pads, warnings };
}
