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

export interface ExportOptions {
  sampleRate?: number; bitDepth?: 16 | 24; from?: number; to?: number;
  /** seconds rendered after the last beat; default = long enough for reverb / delay tails */
  tail?: number;
  /**
   * Render one track only (a stem), always unmuted and ignoring solo.
   * dry: the channel strip (EQ, compressor, fader, pan, automation) with no shared reverb/delay and no master bus.
   * processed: the channel plus its own share of the shared reverb/delay returns and the master volume, before the
   * limiter — so processed stems sum to the pre-limiter mix.
   */
  stem?: { trackId: string; mode: 'dry' | 'processed' };
}

/** Seconds needed after the end for the shared reverb and delay to die away (−60 dB). */
export function effectTail(p: Project): number {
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
  const { buffers, durations } = await prepareAudio(p);
  const seconds = beatsToSec(to - from, p.bpm) + tail;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const stem = opts.stem;
  const g = createMixGraph(ctx, ctx.destination, p);
  if (stem) {
    // a stem is that track's channel alone, with mute/solo ignored (stems are always complete)
    const solo: Project = { ...p, tracks: p.tracks.map((t) => (t.id === stem.trackId ? { ...t, muted: false, solo: false } : { ...t, muted: true, solo: false })) };
    if (stem.mode === 'dry') {
      // dry: channel strip (EQ, comp, fader, pan, automation) straight to the file, no shared FX and no master limiter
      for (const t of solo.tracks) g.channels.set(t.id, buildChannel(g, ctx.destination, false));
    } else {
      // processed: other tracks are silent, so the shared returns carry only this track's sends; skip the limiter
      g.masterVol.disconnect(); g.masterVol.connect(ctx.destination);
    }
    applyMixer(g, solo, false, from);
    scheduleAutomation(g, solo, from, Infinity, (b) => beatsToSec(b - from, p.bpm));
    p = solo;
  } else {
    applyMixer(g, p, false, from);
    scheduleAutomation(g, p, from, Infinity, (b) => beatsToSec(b - from, p.bpm));
  }
  const events = collectEvents(p, from, to, { ongoingAt: from, assetDurations: durations, clampEnd: to });
  const tracks = new Map(p.tracks.map((t) => [t.id, t]));
  for (const ev of events) {
    if (stem && ev.trackId !== stem.trackId) continue;
    const tr = tracks.get(ev.trackId);
    const ch: Channel | undefined = g.channels.get(ev.trackId);
    if (!tr || !ch) continue;
    scheduleEvent(ctx, ev, beatsToSec(ev.beat - from, p.bpm), tr, ch, p, buffers, null);
  }
  return ctx.startRendering();
}

export function wavBlob(buf: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const chans = [buf.getChannelData(0), buf.getChannelData(1)];
  return new Blob([encodeWav(chans, buf.sampleRate, bitDepth)], { type: 'audio/wav' });
}

export async function exportWav(p: Project, opts: ExportOptions = {}): Promise<Blob> {
  return wavBlob(await renderProject(p, opts), opts.bitDepth ?? 16);
}
