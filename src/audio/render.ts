import { audibleTrackIds, collectEvents, type ScheduledEvent } from '../core/schedule';
import { audioClipCents, beatsToSec, projectEndBeat } from '../core/project';
import type { Project, Track } from '../core/types';
import { referencedAssets } from '../store/db';
import { assetDurations, getDecoded, getProcessed } from './assets';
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

/** Decode every referenced original and render every needed pitch-processed version. */
export async function prepareAudio(p: Project): Promise<{ buffers: Map<string, AudioBuffer>; durations: Record<string, number> }> {
  const buffers = new Map<string, AudioBuffer>();
  const ids = referencedAssets(p);
  await Promise.all(ids.map(async (id) => buffers.set(id, await getDecoded(id))));
  await Promise.all(
    p.clips.filter((c) => c.type === 'audio').map(async (c) => {
      if (c.type !== 'audio') return;
      const cents = audioClipCents(c);
      if (Math.abs(cents) >= 0.001) buffers.set(`${c.assetId}|${cents}`, await getProcessed(c.assetId, cents));
    }),
  );
  return { buffers, durations: await assetDurations(ids) };
}

export function bufferFor(buffers: Map<string, AudioBuffer>, assetId: string, cents: number) {
  return Math.abs(cents) < 0.001 ? buffers.get(assetId) : buffers.get(`${assetId}|${cents}`);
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
    if (pad) drumHit(ctx, ch.input, pad, ev.velocity, t, voices, pad.assetId ? buffers.get(pad.assetId) : null);
  } else {
    const cents = playOriginal ? 0 : ev.cents;
    const buf = bufferFor(buffers, ev.clip.assetId, cents);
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
    const gain = Math.pow(10, ev.clip.gainDb / 20);
    const fi = Math.max(0, ev.clip.fadeIn), fo = Math.max(0, ev.clip.fadeOut);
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
