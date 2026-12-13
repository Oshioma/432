import { describeError } from '../lib/errors';
import { idb } from '../store/db';
import { sha256Hex } from '../lib/hash';
import { estimateInWorker, renderInWorker } from '../dsp/client';
import { bufKey, isIdentity, specKey, type RenderSpec } from '../core/audioSpec';
import type { AssetMeta, PitchEstimate } from '../core/types';

/** Decoded originals + derived (pitch-processed) buffers. Originals are never modified. */

let decodeCtx: BaseAudioContext | null = null;
export function setDecodeContext(ctx: BaseAudioContext) { decodeCtx = ctx; }
function dctx(): BaseAudioContext {
  if (!decodeCtx) decodeCtx = new OfflineAudioContext(2, 1, 48000);
  return decodeCtx;
}

const decoded = new Map<string, Promise<AudioBuffer>>();
const resolved = new Map<string, AudioBuffer>();
const processed = new Map<string, Promise<AudioBuffer>>();
const peaks = new Map<string, { min: Float32Array; max: Float32Array; per: number }>();
const listeners = new Set<() => void>();
export const processingKeys = new Set<string>();
export function onAssetsChanged(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
const emit = () => listeners.forEach((f) => f());

export function getDecoded(id: string): Promise<AudioBuffer> {
  let p = decoded.get(id);
  if (!p) {
    p = (async () => {
      const a = await idb.getAsset(id);
      if (!a) throw new Error('Audio asset missing on this device');
      try { return await dctx().decodeAudioData(await a.blob.arrayBuffer()); }
      catch (e) { throw new Error(describeError(e, 'decode', a.name)); }
    })();
    decoded.set(id, p);
    p.then((v) => { resolved.set(id, v); emit(); }, () => decoded.delete(id));
  }
  return p;
}

/** Synchronous access for drawing; kicks off decoding when not yet available. */
export function decodedNow(id: string): AudioBuffer | null {
  const v = resolved.get(id);
  if (!v) void getDecoded(id).catch(() => {});
  return v ?? null;
}

/**
 * Original audio rendered by a spec (duration-preserving pitch, tempo stretch, region cents).
 * Cached in memory and in IndexedDB; the original stays untouched.
 */
export function getRendered(id: string, spec: RenderSpec): Promise<AudioBuffer> {
  if (isIdentity(spec)) return getDecoded(id);
  const key = bufKey(id, spec);
  let p = processed.get(key);
  if (!p) {
    processingKeys.add(key); emit();
    p = (async () => {
      const src = await getDecoded(id);
      const dkey = `${id}|${specKey(spec)}|${src.sampleRate}`;
      const want = Math.max(1, Math.round(src.length * spec.stretch));
      const cached = await idb.getDerived(dkey);
      let chans: Float32Array[];
      if (cached && cached.channels[0]?.length === want) chans = cached.channels;
      else {
        const orig = Array.from({ length: src.numberOfChannels }, (_, i) => src.getChannelData(i));
        chans = await renderInWorker(orig, src.sampleRate, spec);
        void idb.putDerived({ key: dkey, sampleRate: src.sampleRate, channels: chans }).catch(() => {});
      }
      const out = new AudioBuffer({ length: chans[0].length, numberOfChannels: chans.length, sampleRate: src.sampleRate });
      chans.forEach((c, i) => out.copyToChannel(c as Float32Array<ArrayBuffer>, i));
      return out;
    })();
    processed.set(key, p);
    p.finally(() => { processingKeys.delete(key); emit(); }).catch(() => processed.delete(key));
  }
  return p;
}
/** Back-compat helper: pitch only. */
export function getProcessed(id: string, cents: number): Promise<AudioBuffer> {
  return getRendered(id, { cents, stretch: 1, regions: [] });
}
export function isRendering(id: string, spec: RenderSpec) { return processingKeys.has(bufKey(id, spec)); }
export function isProcessing(id: string, cents: number) { return isRendering(id, { cents, stretch: 1, regions: [] }); }

export function getPeaks(buf: AudioBuffer, id: string, per = 256) {
  const k = `${id}|${per}`;
  const hit = peaks.get(k);
  if (hit) return hit;
  const n = Math.ceil(buf.length / per);
  const min = new Float32Array(n), max = new Float32Array(n);
  const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  for (let i = 0; i < n; i++) {
    let lo = 0, hi = 0;
    const s = i * per, e = Math.min(buf.length, s + per);
    for (const c of chans) for (let j = s; j < e; j++) { const v = c[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
    min[i] = lo; max[i] = hi;
  }
  const r = { min, max, per };
  peaks.set(k, r);
  return r;
}

export async function estimateBufferPitch(buf: AudioBuffer, startSec = 0, durSec?: number): Promise<PitchEstimate | null> {
  const s = Math.floor(startSec * buf.sampleRate);
  const e = Math.min(buf.length, durSec != null ? s + Math.floor(durSec * buf.sampleRate) : buf.length);
  const mono = new Float32Array(Math.max(0, e - s));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += d[s + i] / buf.numberOfChannels;
  }
  return estimateInWorker(mono, buf.sampleRate);
}

/** Store original bytes (content-addressed). Returns metadata; decoding validates the file. */
/** Store a sample (content-addressed). `keep: false` (bulk downloads) checks and stores it without holding its decoded audio in memory. */
export async function addAsset(blob: Blob, name: string, opts: { keep?: boolean } = {}): Promise<AssetMeta> {
  const bytes = await blob.arrayBuffer();
  const id = await sha256Hex(bytes);
  const existing = await idb.assetMeta(id);
  if (existing) return existing;
  if (!bytes.byteLength) throw new Error(`“${name}” is empty (0 bytes).`);
  let buf: AudioBuffer;
  try { buf = await dctx().decodeAudioData(bytes.slice(0)); }
  catch (e) { throw new Error(describeError(e, 'decode', name)); }
  if (!buf.length) throw new Error(`“${name}” decoded to no audio.`);
  const meta: AssetMeta = {
    id, name, mime: blob.type || guessMime(name), size: bytes.byteLength, duration: buf.duration,
    sampleRate: buf.sampleRate, channels: buf.numberOfChannels, createdAt: Date.now(),
  };
  await idb.putAsset({ ...meta, blob: new Blob([bytes], { type: meta.mime }) });
  if (opts.keep !== false) {
    decoded.set(id, Promise.resolve(buf));
    resolved.set(id, buf);
    emit();
  }
  return meta;
}

export function guessMime(name: string) {
  const ext = name.split('.').pop()?.toLowerCase();
  return ({ wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', webm: 'audio/webm', aif: 'audio/aiff', aiff: 'audio/aiff' } as Record<string, string>)[ext ?? ''] ?? 'application/octet-stream';
}
export function extForMime(mime: string, name = '') {
  const fromName = name.includes('.') ? name.split('.').pop() : '';
  if (fromName && fromName.length <= 5) return fromName;
  return ({ 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/webm': 'webm' } as Record<string, string>)[mime] ?? 'bin';
}

export async function assetDurations(ids: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await Promise.all(ids.map(async (id) => { const m = await idb.assetMeta(id); if (m) out[id] = m.duration; }));
  return out;
}
