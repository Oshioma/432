import { audibleTrackIds, collectEvents, type ScheduledEvent } from '../core/schedule';
import { beatsToSec, projectEndBeat } from '../core/project';
import { bufKey, clipSpec, isIdentity, padSpec, type RenderSpec } from '../core/audioSpec';
import type { Project, Track } from '../core/types';
import { referencedAssets } from '../store/db';
import { assetDurations, getDecoded, getRendered } from './assets';
import { drumHit, samplerVoice, synthVoice, type VoiceSet } from './instruments';
import { encodeWav } from '../dsp/wav';

/** Mixer graph shared by live playback and export, so both apply identical gain/pan/mute/solo. */
export interface Channel { input: GainNode; vol: GainNode; pan: StereoPannerNode; gate: GainNode }
export type Mixer = Map<string, Channel>;

/** Master bus (gain → limiter) used identically by live playback and export. */
export function buildMasterBus(ctx: BaseAudioContext, dest: AudioNode): GainNode {
  const input = ctx.createGain();
  input.gain.value = 0.8;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -4;
  lim.knee.value = 4;
  lim.ratio.value = 16;
  lim.attack.value = 0.002;
  lim.release.value = 0.15;
  input.connect(lim).connect(dest);
  return input;
}

export function buildChannel(ctx: BaseAudioContext, dest: AudioNode): Channel {
  const input = ctx.createGain();
  const vol = ctx.createGain();
  const pan = ctx.createStereoPanner();
  const gate = ctx.createGain();
  input.connect(vol).connect(pan).connect(gate).connect(dest);
  return { input, vol, pan, gate };
}

export function applyMixer(ctx: BaseAudioContext, mixer: Mixer, p: Project, dest: AudioNode, smooth = true) {
  const audible = audibleTrackIds(p);
  const now = ctx.currentTime;
  for (const t of p.tracks) {
    let ch = mixer.get(t.id);
    if (!ch) { ch = buildChannel(ctx, dest); mixer.set(t.id, ch); }
    const set = (param: AudioParam, v: number) => (smooth ? param.setTargetAtTime(v, now, 0.015) : (param.value = v));
    set(ch.vol.gain, t.volume);
    set(ch.pan.pan, t.pan);
    set(ch.gate.gain, audible.has(t.id) ? 1 : 0);
  }
  for (const [id, ch] of mixer) {
    if (!p.tracks.some((t) => t.id === id)) { ch.gate.disconnect(); mixer.delete(id); }
  }
}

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
export async function prepareAudio(p: Project, withOriginals = false): Promise<{ buffers: Map<string, AudioBuffer>; durations: Record<string, number> }> {
  const buffers = new Map<string, AudioBuffer>();
  const ids = referencedAssets(p);
  await Promise.all(ids.map(async (id) => buffers.set(id, await getDecoded(id))));
  await Promise.all(neededRenders(p, withOriginals).map(async ({ assetId, spec }) => buffers.set(bufKey(assetId, spec), await getRendered(assetId, spec))));
  return { buffers, durations: await assetDurations(ids) };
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
      synthVoice(ctx, ch.input, track.synth, ev.pitch, ev.velocity, t, voices).release(t + dur);
    } else if (track.kind === 'sampler' && track.sampler?.assetId) {
      const b = buffers.get(track.sampler.assetId);
      if (b) samplerVoice(ctx, ch.input, track.sampler, b, ev.pitch, ev.velocity, t, voices).release(t + dur);
    }
  } else if (ev.kind === 'drum') {
    const pad = track.drums?.pads[ev.padIndex];
    if (pad) {
      const spec = padSpec(pad, p.bpm, track.drums?.slicer);
      drumHit(ctx, ch.input, pad, ev.velocity, t, voices, pad.assetId ? bufferFor(buffers, pad.assetId, spec) ?? null : null, spec.stretch);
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

export interface ExportOptions { sampleRate?: number; bitDepth?: 16 | 24; from?: number; to?: number; tail?: number }

/** Offline render of the arrangement through the same mixer and scheduling code as playback. */
export async function renderProject(p: Project, opts: ExportOptions = {}): Promise<AudioBuffer> {
  const sr = opts.sampleRate ?? 44100;
  const from = opts.from ?? 0;
  const to = opts.to ?? Math.max(projectEndBeat(p), 1);
  const tail = opts.tail ?? 2;
  const { buffers, durations } = await prepareAudio(p);
  const seconds = beatsToSec(to - from, p.bpm) + tail;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const master = buildMasterBus(ctx, ctx.destination);
  const mixer: Mixer = new Map();
  applyMixer(ctx, mixer, p, master, false);
  const events = collectEvents(p, from, to, { ongoingAt: from, assetDurations: durations, clampEnd: to });
  const tracks = new Map(p.tracks.map((t) => [t.id, t]));
  for (const ev of events) {
    const tr = tracks.get(ev.trackId);
    const ch = mixer.get(ev.trackId);
    if (!tr || !ch) continue;
    scheduleEvent(ctx, ev, beatsToSec(ev.beat - from, p.bpm), tr, ch, p, buffers, null);
  }
  return ctx.startRendering();
}

export async function exportWav(p: Project, opts: ExportOptions = {}): Promise<Blob> {
  const buf = await renderProject(p, opts);
  const chans = [buf.getChannelData(0), buf.getChannelData(1)];
  return new Blob([encodeWav(chans, buf.sampleRate, opts.bitDepth ?? 16)], { type: 'audio/wav' });
}
