import { ensurePadFxWorklet } from './padFx';
import { activeFx, padFxTail, REVERSED, reverseKey, splitAtReverse } from '../core/padFx';
import { collectEvents, type ScheduledEvent } from '../core/schedule';
import { applyMixer, buildChannel, createMixGraph, scheduleAutomation, type Channel } from './mixer';
import { beatsToSec, projectEndBeat } from '../core/project';
import { bufKey, clipSpec, isIdentity, padSpec, type RenderSpec } from '../core/audioSpec';
import type { Project, Track } from '../core/types';
import { referencedAssets } from '../store/db';
import { assetDurations, getDecoded, getRendered } from './assets';
import { drumHit, samplerVoice, synthVoice, type VoiceSet } from './instruments';
import { encodeWav } from '../dsp/wav';

export type { Channel, Mixer } from './mixer';

/** Every (asset, render spec) the project needs at its current tempo. */
export function neededRenders(p: Project, withOriginals = false): { assetId: string; spec: RenderSpec }[] {
  const out = new Map<string, { assetId: string; spec: RenderSpec }>();
  const add = (assetId: string, spec: RenderSpec) => { if (!isIdentity(spec)) out.set(bufKey(assetId, spec), { assetId, spec }); };
  for (const c of p.clips) {
    if (c.type !== 'audio') continue;
    add(c.assetId, clipSpec(c, p.bpm));
    if (withOriginals) add(c.assetId, clipSpec(c, p.bpm, true));
    for (const t of c.takes ?? []) {
      add(t.assetId, clipSpec(c, p.bpm, false, t));
      if (withOriginals) add(t.assetId, clipSpec(c, p.bpm, true, t));
    }
  }
  for (const t of p.tracks) {
    for (const pad of t.drums?.pads ?? []) if (pad.voice === 'sample' && pad.assetId) add(pad.assetId, padSpec(pad, p.bpm, t.drums?.slicer));
  }
  return [...out.values()];
}

/** Decode every referenced original and render every needed derivative (pitch / tempo / regions). */
export async function prepareAudio(p: Project, withOriginals = false, sampleRate?: number): Promise<{ buffers: Map<string, AudioBuffer>; durations: Record<string, number> }> {
  const buffers = new Map<string, AudioBuffer>();
  const ids = referencedAssets(p);
  await Promise.all(ids.map(async (id) => buffers.set(id, await getDecoded(id))));
  await Promise.all(neededRenders(p, withOriginals).map(async ({ assetId, spec }) => buffers.set(bufKey(assetId, spec), await getRendered(assetId, spec))));
  if (sampleRate) await prepareReverse(p, buffers, sampleRate);
  return { buffers, durations: await assetDurations(ids) };
}

/** Drum pads with a Reverse effect: render each hit (with the effects above the Reverse) once, reversed, into REVERSED. */
export async function prepareReverse(p: Project, buffers: Map<string, AudioBuffer>, sr: number) {
  const jobs: Promise<void>[] = [];
  for (const t of p.tracks) for (const pad of t.drums?.pads ?? []) {
    const [before, rev] = splitAtReverse(activeFx(pad.fx));
    if (!rev) continue;
    const spec = padSpec(pad, p.bpm, t.drums?.slicer);
    const sample = pad.assetId ? bufferFor(buffers, pad.assetId, spec) ?? null : null;
    if (pad.assetId && !sample) continue;
    const key = reverseKey(pad, before, p.bpm, sr, spec.stretch);
    if (REVERSED.has(key)) continue;
    jobs.push((async () => {
      const len = Math.min(8, (sample ? sample.duration : Math.max(0.05, pad.decay)) + 0.15 + padFxTail(before, p.bpm));
      const oc = new OfflineAudioContext(2, Math.ceil(len * sr), sr);
      await ensurePadFxWorklet(oc);
      drumHit(oc, oc.destination, { ...pad, gain: 1, fx: before, mute: false, solo: false }, 1, 0, null, sample, spec.stretch, p.bpm);
      const b = await oc.startRendering();
      // drop the silent end, then reverse: the tail comes first, the attack last
      let last = 0;
      for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = d.length - 1; i > last; i--) if (Math.abs(d[i]) > 1e-4) { last = i; break; } }
      const n = Math.max(1, last + 1), out = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c), o = out.getChannelData(c); for (let i = 0; i < n; i++) o[i] = d[n - 1 - i]; }
      if (REVERSED.size > 200) REVERSED.delete(REVERSED.keys().next().value!);
      REVERSED.set(key, out);
    })());
  }
  await Promise.all(jobs);
}

export function bufferFor(buffers: Map<string, AudioBuffer>, assetId: string, spec: RenderSpec) {
  return buffers.get(bufKey(assetId, spec));
}

/** Schedule one event into the graph at ctx time `t`. */
export function scheduleEvent(
  ctx: BaseAudioContext, ev: ScheduledEvent, t: number, track: Track, ch: Channel, p: Project,
  buffers: Map<string, AudioBuffer>, voices: VoiceSet | null, playOriginal = false,
) {
  if (ev.kind === 'note') {
    const dur = beatsToSec(ev.lengthBeats, p.bpm);
    if (track.kind === 'synth' && track.synth) {
      synthVoice(ctx, ch.input, track.synth, ev.pitch, ev.velocity, t, voices, buffers).release(t + dur);
    } else if (track.kind === 'sampler' && track.sampler?.assetId) {
      const b = buffers.get(track.sampler.assetId);
      if (b) samplerVoice(ctx, ch.input, track.sampler, b, ev.pitch, ev.velocity, t, voices).release(t + dur);
    }
  } else if (ev.kind === 'drum') {
    const pad = track.drums?.pads[ev.padIndex];
    if (pad) {
      const spec = padSpec(pad, p.bpm, track.drums?.slicer);
      drumHit(ctx, ch.input, pad, ev.velocity, t, voices, pad.assetId ? bufferFor(buffers, pad.assetId, spec) ?? null : null, spec.stretch, p.bpm);
    }
  } else {
    const spec = playOriginal ? { ...ev.spec, cents: 0, regions: [] } : ev.spec;
    const buf = bufferFor(buffers, ev.assetId, spec);
    if (!buf) return;
    let start = t, offset = ev.sourceOffset, dur = ev.duration, into = ev.intoClip;
    if (start < ctx.currentTime) { // late: skip ahead rather than shift the audio
      const late = ctx.currentTime - start + 0.005;
      start += late; offset += late; dur -= late; into += late;
      if (dur <= 0) return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    const gain = ev.gain;
    const fi = Math.max(0, ev.fadeIn), fo = Math.max(0, ev.fadeOut);
    const remainingTotal = ev.clipDurationSec - into;
    if (into < fi) {
      g.gain.setValueAtTime(gain * (into / fi), start);
      g.gain.linearRampToValueAtTime(gain, start + (fi - into));
    } else g.gain.setValueAtTime(gain, start);
    const foStart = start + remainingTotal - fo;
    if (fo > 0) {
      if (foStart > start) g.gain.setValueAtTime(gain, foStart);
      g.gain.linearRampToValueAtTime(0, start + remainingTotal);
    }
    src.connect(g).connect(ch.input);
    src.start(start, offset, dur);
    if (voices) {
      const v = {
        end: start + dur,
        release() {},
        kill(now: number) {
          g.gain.cancelScheduledValues(now);
          g.gain.setTargetAtTime(0, now, 0.01);
          try { src.stop(now + 0.06); } catch { /* */ }
        },
      };
      voices.add(v);
      src.addEventListener('ended', () => voices.delete(v));
    }
  }
}

export interface ExportOptions {
  sampleRate?: number; bitDepth?: 16 | 24; from?: number; to?: number;
  /** false = bypass the master limiter (and its ceiling); default true */
  limiter?: boolean;
  /** seconds rendered after the last beat; default = long enough for reverb / delay tails */
  tail?: number;
  /**
   * Stems (all the same length, starting at `from`, so they line up at zero in any DAW):
   * dry       — one track's channel strip (EQ, compressor, fader, pan, its automation), no shared reverb/delay,
   *             no master volume or limiter. Mute/solo ignored: a stem is always complete.
   * processed — the same plus that track's own share of the shared reverb/delay returns, through the master
   *             volume, before the limiter. Processed stems sum to the mix before the limiter.
   * fx        — only the shared reverb + delay returns fed by every audible track (no dry signal, no master).
   *             Dry stems + the FX stem sum to the mix before master volume and limiter.
   */
  stem?: { trackId: string; mode: 'dry' | 'processed' } | { mode: 'fx' };
}

/** Seconds needed after the end for the shared reverb and delay to die away (−60 dB). */
export function effectTail(p: Project): number {
  // per-drum effects (echo, space, resonator) ring past the last hit
  const padTail = Math.max(0, ...p.tracks.flatMap((t) => (t.drums?.pads ?? []).map((pd) => padFxTail(pd.fx, p.bpm))));
  return Math.min(20, Math.max(padTail + 0.5, sendTail(p)));
}
function sendTail(p: Project): number {
  const sends = p.tracks.some((t) => (t.fx?.sendReverb ?? 0) > 0 || (t.fx?.sendDelay ?? 0) > 0 ||
    (t.automation ?? []).some((l) => (l.param === 'sendReverb' || l.param === 'sendDelay') && l.points.some((x) => x.value > 0)));
  if (!sends) return 2;
  const m = p.master!;
  const dt = (m.delayBeats * 60) / p.bpm;
  const fb = Math.min(0.9, Math.max(0.01, m.delayFeedback));
  const delayTail = dt * Math.ceil(Math.log(0.001) / Math.log(fb));
  return Math.min(20, Math.max(2, m.reverbDecay + 0.5, delayTail + 0.2));
}

/** Offline render of the arrangement through the same mixer, automation and scheduling code as playback. */
export async function renderProject(p: Project, opts: ExportOptions = {}): Promise<AudioBuffer> {
  const sr = opts.sampleRate ?? 44100;
  const from = opts.from ?? 0;
  const to = opts.to ?? Math.max(projectEndBeat(p), 1);
  const tail = opts.tail ?? effectTail(p);
  const { buffers, durations } = await prepareAudio(p, false, sr);
  const seconds = beatsToSec(to - from, p.bpm) + tail;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  await ensurePadFxWorklet(ctx);
  const stem = opts.stem;
  const g = createMixGraph(ctx, ctx.destination, p);
  const timeOf = (b: number) => beatsToSec(b - from, p.bpm);
  if (opts.limiter === false && !stem) { g.masterVol.disconnect(); g.masterVol.connect(ctx.destination); }
  let only: string | null = null;
  if (stem?.mode === 'fx') {
    const sink = ctx.createGain(); // dry outputs go nowhere; sends still feed the shared returns
    for (const t of p.tracks) g.channels.set(t.id, buildChannel(g, sink, true));
    g.master.disconnect(); g.master.connect(ctx.destination);
  } else if (stem) {
    only = stem.trackId;
    p = { ...p, tracks: p.tracks.map((t) => ({ ...t, mute: t.id !== stem.trackId, solo: false })) };
    if (stem.mode === 'dry') for (const t of p.tracks) g.channels.set(t.id, buildChannel(g, ctx.destination, false));
    else { g.masterVol.disconnect(); g.masterVol.connect(ctx.destination); }
  }
  applyMixer(g, p, false, from);
  scheduleAutomation(g, p, from, Infinity, timeOf);
  const events = collectEvents(p, from, to, { ongoingAt: from, assetDurations: durations, clampEnd: to });
  const tracks = new Map(p.tracks.map((t) => [t.id, t]));
  for (const ev of events) {
    if (only && ev.trackId !== only) continue;
    const tr = tracks.get(ev.trackId);
    const ch: Channel | undefined = g.channels.get(ev.trackId);
    if (!tr || !ch) continue;
    scheduleEvent(ctx, ev, beatsToSec(ev.beat - from, p.bpm), tr, ch, p, buffers, null);
  }
  return ctx.startRendering();
}

export const tuningInfo = (title: string, extra = '') => ({
  INAM: title.slice(0, 200),
  ICMT: `Tuning: A4 = 432 Hz (12-TET), rendered by 432 Studio.${extra ? ' ' + extra : ''}`,
  ISFT: '432 Studio',
});

export function wavBlob(buf: AudioBuffer, bitDepth: 16 | 24 = 16, info?: Record<string, string>): Blob {
  const chans = [buf.getChannelData(0), buf.getChannelData(1)];
  return new Blob([encodeWav(chans, buf.sampleRate, bitDepth, info)], { type: 'audio/wav' });
}

export async function exportWav(p: Project, opts: ExportOptions = {}): Promise<Blob> {
  return wavBlob(await renderProject(p, opts), opts.bitDepth ?? 16, tuningInfo(p.name));
}

export interface StemResult { name: string; blob: Blob; trackId: string | null; muted: boolean }

/**
 * Time-aligned stems: every file starts at `from` and has the same length (including the effect tail), so
 * they line up when dropped at bar 1 in a DAW. Tracks with no clips are skipped.
 */
export async function renderStems(p: Project, mode: 'dry' | 'processed', opts: ExportOptions = {}, onProgress?: (i: number, n: number) => void): Promise<StemResult[]> {
  const to = opts.to ?? Math.max(projectEndBeat(p), 1);
  const tail = opts.tail ?? effectTail(p);
  const base = { ...opts, to, tail };
  const used = p.tracks.filter((t) => p.clips.some((c) => c.trackId === t.id));
  const anySolo = p.tracks.some((t) => t.solo);
  const out: StemResult[] = [];
  const pad = String(used.length + 1).length;
  let i = 0;
  const n = used.length + (mode === 'dry' ? 1 : 0);
  for (const t of used) {
    onProgress?.(i, n);
    const buf = await renderProject(p, { ...base, stem: { trackId: t.id, mode } });
    const muted = t.mute || (anySolo && !t.solo);
    const name = `${String(++i).padStart(pad, '0')} ${t.name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60)} (${mode}).wav`;
    out.push({ name, trackId: t.id, muted, blob: wavBlob(buf, opts.bitDepth ?? 24, tuningInfo(`${p.name} — ${t.name}`, `Stem (${mode}), starts at bar 1.`)) });
  }
  if (mode === 'dry') {
    onProgress?.(i, n);
    const buf = await renderProject(p, { ...base, stem: { mode: 'fx' } });
    out.push({ name: `${String(++i).padStart(pad, '0')} FX returns (reverb + delay).wav`, trackId: null, muted: false, blob: wavBlob(buf, opts.bitDepth ?? 24, tuningInfo(`${p.name} — FX returns`, 'Shared reverb and delay returns only.')) });
  }
  onProgress?.(n, n);
  return out;
}
