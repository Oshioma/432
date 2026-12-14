import { applyPadFx, ensurePadFxWorklet } from './padFx';
import { REVERSED, activeFx, intensity, param, splitAtReverse } from '../core/padFx';
import type { PadFx, Track } from '../core/types';
import type { Voice, VoiceSet } from './instruments';

/**
 * A track's sound effects (Instrument › FX) on one note or audio clip: the same effects as the drum pads, built per
 * note so Swell, Pitch Drop, Vibrato and the rest start with each note. Reverse is first in the chain:
 *  - an audio clip plays backwards (the whole clip, or each comp segment);
 *  - a note plays its first `length` seconds backwards, swelling into its attack (pre-rendered: prepareNoteReverses).
 */

const flipped = new WeakMap<AudioBuffer, AudioBuffer>();
/** The buffer backwards (cached per buffer). */
export function reversedBuffer(b: AudioBuffer): AudioBuffer {
  let r = flipped.get(b);
  if (!r) {
    r = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: b.length, sampleRate: b.sampleRate });
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c), o = r.getChannelData(c), n = d.length; for (let i = 0; i < n; i++) o[i] = d[n - 1 - i]; }
    flipped.set(b, r);
  }
  return r;
}

export interface ReversedPlay { buf: AudioBuffer; offset: number; len: number; gain: number }

/**
 * Play one sound through `list`. `play(into, set)` starts the dry sound into `into` and returns its voice; `dur` is
 * how long the dry sound lasts (note + release, or the clip), or null while a key is held. `reversed` says how to
 * play the sound backwards when Reverse is on (null: not ready yet, the forward sound plays instead).
 */
export function soundFxVoice(
  ctx: BaseAudioContext, dest: AudioNode, list: PadFx[] | undefined, when: number, dur: number | null, bpm: number,
  set: VoiceSet | null, play: (into: AudioNode, set: VoiceSet | null) => Voice | null, reversed?: (rev: PadFx) => ReversedPlay | null,
): Voice | null {
  const fx = activeFx(list);
  if (!fx.length) return play(dest, set);
  const sources: AudioScheduledSourceNode[] = [];
  const post = ctx.createGain();
  post.connect(dest);
  const D = dur ?? 30;
  const [, rev, after] = splitAtReverse(fx); // Reverse is first in the chain: nothing comes before it
  const r = rev ? reversed?.(rev) ?? null : null;
  let inner: Voice | null = null, tail = 0, revEnd = when;
  if (!r) {
    const inp = ctx.createGain();
    tail = applyPadFx(ctx, inp, post, fx.filter((f) => f.type !== 'reverse'), when, D, bpm, sources, { to: dest });
    inner = play(inp, null);
  } else {
    const amt = intensity(rev!), mid = ctx.createGain();
    if (amt < 0.999) { const fwd = ctx.createGain(); fwd.gain.value = 1 - amt; fwd.connect(mid); inner = play(fwd, null); }
    const src = ctx.createBufferSource(); src.buffer = r.buf;
    const g = ctx.createGain(), peak = r.gain * amt, fade = param(rev!, 'fade') * Math.min(r.len, param(rev!, 'length'));
    g.gain.setValueAtTime(fade > 0.002 ? 0 : peak, when);
    if (fade > 0.002) g.gain.linearRampToValueAtTime(peak, when + fade);
    g.gain.setValueAtTime(peak, when + Math.max(fade, r.len - 0.005));
    g.gain.linearRampToValueAtTime(0, when + r.len); // click-free end
    src.connect(g).connect(mid);
    src.start(when, r.offset, r.len);
    sources.push(src);
    revEnd = when + r.len;
    tail = applyPadFx(ctx, mid, post, after, when, Math.max(D, r.len), bpm, sources, { to: dest });
  }
  if (!inner && !r) return null;
  const life = ctx.createConstantSource(); // silent: tells the voice set when everything has died away
  life.start(when);
  const stopAll = (at: number) => { sources.forEach((s) => { try { s.stop(at); } catch { /* */ } }); try { life.stop(at); } catch { /* */ } };
  const v: Voice = {
    end: dur == null ? Infinity : Math.max(when + dur, revEnd) + tail + 0.05,
    release(at) {
      inner?.release(at);
      v.end = Math.max(Number.isFinite(inner?.end ?? at) ? inner?.end ?? at : at, revEnd) + tail + 0.1;
      stopAll(v.end);
    },
    kill(now) {
      inner?.kill(now);
      post.gain.cancelScheduledValues(now);
      post.gain.setTargetAtTime(0, now, 0.01);
      stopAll(now + 0.08);
      v.end = now + 0.08;
    },
  };
  if (dur != null) { try { life.stop(v.end); } catch { /* */ } }
  if (set) { set.add(v); life.addEventListener('ended', () => set.delete(v)); }
  return v;
}

// ---- Reverse on notes: each note's first `length` seconds, rendered once and reversed
export const noteReverseLen = (rev: PadFx, noteSec: number, release: number) =>
  Math.round(Math.max(0.02, Math.min(param(rev, 'length'), noteSec + release)) * 100) / 100;
export function noteReverseKey(track: Track, pitch: number, len: number, velocity: number, sr: number) {
  return JSON.stringify(['note', track.kind, track.synth ?? null, track.sampler ?? null, pitch, len, Math.round(velocity * 4) / 4, sr]);
}
export const trackRelease = (t: Track) => Math.max(0.01, (t.kind === 'synth' ? t.synth?.release : t.sampler?.release) ?? 0.1);

type Render = (ctx: BaseAudioContext, dest: AudioNode, pitch: number, velocity: number, when: number) => Voice | null;
/** Render a note's first `len` seconds offline and store it reversed (no-op if already there). */
export async function renderNoteReverse(key: string, len: number, noteSec: number, sr: number, pitch: number, velocity: number, renderVoice: Render) {
  if (REVERSED.has(key)) return;
  const oc = new OfflineAudioContext(2, Math.max(1, Math.ceil(len * sr)), sr);
  await ensurePadFxWorklet(oc);
  const v = renderVoice(oc, oc.destination, pitch, Math.round(velocity * 4) / 4 || 0.25, 0);
  v?.release(Math.min(noteSec, len)); // a short note's release is inside the window
  const b = await oc.startRendering();
  if (REVERSED.size > 400) REVERSED.delete(REVERSED.keys().next().value!);
  REVERSED.set(key, reversedBuffer(b));
}
