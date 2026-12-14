import { applyPadFx } from './padFx';
import { REVERSED, activeFx, intensity, param, reverseKey, splitAtReverse } from '../core/padFx';
import { centsToRatio, midiToFreq, referenceFor, samplerPlaybackRate, PROJECT_A4 } from '../core/tuning';
import { DESIGNED_HZ } from '../core/drumPitch';
import type { BellModes, DrumPad, SampleZone, SamplerParams, SynthParams } from '../core/types';

/** A sounding voice. release() schedules the note-off; kill() silences immediately (transport stop). */
export interface Voice {
  release(at: number): void;
  kill(now: number): void;
  end: number; // ctx time after which the voice is silent (Infinity while held)
}

export type VoiceSet = Set<Voice>;

function track(set: VoiceSet | null, v: Voice, sources: AudioScheduledSourceNode[]) {
  if (!set) return v;
  set.add(v);
  sources[0]?.addEventListener('ended', () => set.delete(v));
  return v;
}

function envAt(dt: number, a: number, d: number, s: number, peak: number) {
  if (dt <= 0) return 0;
  if (dt < a) return (peak * dt) / a;
  if (dt < a + d) return peak + (s * peak - peak) * ((dt - a) / d);
  return s * peak;
}

function adsr(param: AudioParam, t0: number, a: number, d: number, s: number, peak: number, floor = 0) {
  param.setValueAtTime(floor, t0);
  param.linearRampToValueAtTime(floor + peak, t0 + a);
  param.linearRampToValueAtTime(floor + s * peak, t0 + a + d);
}

function releaseParam(param: AudioParam, t0: number, at: number, a: number, d: number, s: number, peak: number, rel: number, floor = 0) {
  const v = floor + envAt(at - t0, a, d, s, peak);
  // Rebuild the envelope up to the release point. Cancelling only from `at` would also drop an attack/decay ramp
  // that ends after it, so a note shorter than its attack (slow pads) stayed silent until the release.
  param.cancelScheduledValues(t0);
  param.setValueAtTime(floor, t0);
  if (at > t0) {
    if (at <= t0 + a) param.linearRampToValueAtTime(v, at);
    else {
      param.linearRampToValueAtTime(floor + peak, t0 + a);
      if (at <= t0 + a + d) param.linearRampToValueAtTime(v, at);
      else { param.linearRampToValueAtTime(floor + s * peak, t0 + a + d); param.setValueAtTime(v, at); }
    }
  }
  param.setValueAtTime(v, at);
  param.linearRampToValueAtTime(floor, at + rel);
}

// one second of fixed noise per audio context (deterministic, so playback and exports match)
const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function strikeNoise(ctx: BaseAudioContext) {
  let b = noiseBuffers.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    let x = 0x2545f491;
    for (let i = 0; i < d.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; d[i] = ((x >>> 0) / 4294967296) * 2 - 1; }
    noiseBuffers.set(ctx, b);
  }
  return b;
}

/**
 * A struck bell / gong / bowl from its partials (see BellModes). Smaller bells ring shorter: ring times scale with
 * the note (longer below middle C, shorter above). Playing softer takes the upper partials down (`bright`).
 */
/** When a source can stop by itself (a bell partial that has rung out): a later release never keeps it running. */
const naturalEnd = new WeakMap<AudioScheduledSourceNode, number>();
function stopBy(o: AudioScheduledSourceNode, at: number) { try { o.stop(Math.min(at, naturalEnd.get(o) ?? Infinity)); } catch { /* already stopped */ } }

// ---- bell notes, calculated once: a modal bell is ~10 sine partials with their own decays plus a strike, which is
// heavy to run live for every note (a run of notes kept ~20 bells × 11 sources going). Each note (and loudness step)
// is rendered once in the background and then played back like a recorded instrument; until it's ready (the first
// time a note is ever played live) the partials run live as before — the same sound.
const BELL_SR = 32000, BELL_MAX_LEN = 8, BELL_VEL_STEPS = 8, BELL_CACHE_MAX = 64;
const bellCache = new Map<string, AudioBuffer>();
const bellPending = new Map<string, Promise<void>>();
const modesKeys = new WeakMap<BellModes, string>();
const bellVel = (v: number) => Math.max(1, Math.min(BELL_VEL_STEPS, Math.round(v * BELL_VEL_STEPS))) / BELL_VEL_STEPS;
function bellKey(m: BellModes, note: number, velocity: number) {
  let mk = modesKeys.get(m);
  if (!mk) { mk = JSON.stringify(m); modesKeys.set(m, mk); }
  return `${mk}|${note}|${bellVel(velocity)}`;
}
/** seconds until every partial has rung out (−60 dB), capped */
function bellLength(m: BellModes, freq: number) {
  const size = Math.min(2.2, Math.max(0.35, Math.pow(261.6 / freq, 0.35)));
  return Math.min(BELL_MAX_LEN, Math.max(0.5, ...m.partials.map(([, , ring, , bloom = 0]) => bloom + ring * size)) + 0.05);
}
export function bellBuffer(m: BellModes, note: number, velocity: number): AudioBuffer | undefined {
  const k = bellKey(m, note, velocity), b = bellCache.get(k);
  if (b) { bellCache.delete(k); bellCache.set(k, b); } // most recently used last
  return b;
}
export function warmBell(m: BellModes, note: number, velocity: number): Promise<void> {
  const k = bellKey(m, note, velocity);
  if (bellCache.has(k)) return Promise.resolve();
  let pr = bellPending.get(k);
  if (pr) return pr;
  if (typeof OfflineAudioContext === 'undefined') return Promise.resolve();
  const freq = midiToFreq(note, PROJECT_A4), len = bellLength(m, freq);
  const octx = new OfflineAudioContext(1, Math.ceil(len * BELL_SR), BELL_SR);
  bellPartials(octx, octx.destination, m, freq, bellVel(velocity), 0, []);
  pr = octx.startRendering().then((buf) => {
    const d = buf.getChannelData(0), fade = Math.min(d.length, Math.round(0.25 * BELL_SR)); // no click at the cut
    for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
    bellCache.set(k, buf);
    while (bellCache.size > BELL_CACHE_MAX) bellCache.delete(bellCache.keys().next().value!);
  }).catch(() => { /* live partials keep working */ }).finally(() => bellPending.delete(k));
  bellPending.set(k, pr);
  return pr;
}
/** Render every bell note a project plays (before playback / export), a few at a time. */
export async function warmProjectBells(p: { tracks: { id: string; kind: string; synth?: SynthParams }[]; clips: { trackId: string; type: string; notes?: { pitch: number; velocity: number }[] }[] }) {
  const jobs: [BellModes, number, number][] = [];
  const seen = new Set<string>();
  for (const t of p.tracks) {
    const m = t.kind === 'synth' && t.synth?.modes && !t.synth.sample ? t.synth.modes : null;
    if (!m) continue;
    for (const c of p.clips) {
      if (c.trackId !== t.id || c.type !== 'midi' || !c.notes) continue;
      for (const n of c.notes) { const k = bellKey(m, n.pitch, n.velocity / 127); if (!seen.has(k) && !bellCache.has(k)) { seen.add(k); jobs.push([m, n.pitch, n.velocity / 127]); } }
    }
  }
  for (let i = 0; i < Math.min(jobs.length, BELL_CACHE_MAX); i += 6) await Promise.all(jobs.slice(i, i + 6).map(([m, n, v]) => warmBell(m, n, v)));
}
/** cached bell notes (tests) */
export function bellCacheSize() { return bellCache.size; }

function bellPartials(ctx: BaseAudioContext, out: AudioNode, m: BellModes, freq: number, velocity: number, when: number, sources: AudioScheduledSourceNode[]) {
  const nyquist = ctx.sampleRate * 0.45;
  const size = Math.min(2.2, Math.max(0.35, Math.pow(261.6 / freq, 0.35)));
  const bright = m.bright ?? 0.5;
  const sum = m.partials.reduce((a, [, l]) => a + l, 0);
  const norm = 1 / Math.max(1, sum * 0.7);
  const bendTo = m.bend ? Math.pow(2, m.bend.cents / 1200) : 1;
  for (const [ratio, level, ring, beat = 0, bloom = 0] of m.partials) {
    const f = freq * ratio;
    if (f > nyquist || f < 16 || level <= 0) continue;
    const lv = level * norm * (ratio > 1 ? Math.pow(Math.max(0.05, velocity), bright * Math.log2(ratio)) : 1);
    const tau = Math.max(0.01, ring * size) / 6.9; // ring = seconds to fall 60 dB
    const g = ctx.createGain();
    if (bloom > 0) {
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(lv, when + bloom);
      g.gain.setTargetAtTime(0, when + bloom, tau);
    } else {
      g.gain.setValueAtTime(lv, when);
      g.gain.setTargetAtTime(0, when + 0.001, tau);
    }
    g.connect(out);
    for (const df of beat > 0 ? [-beat / 2, beat / 2] : [0]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const f0 = f + df;
      o.frequency.setValueAtTime(f0, when);
      if (m.bend) o.frequency.exponentialRampToValueAtTime(Math.min(nyquist, f0 * bendTo), when + Math.max(0.01, m.bend.time));
      if (beat > 0) { const h = ctx.createGain(); h.gain.value = 0.5; o.connect(h).connect(g); } else o.connect(g);
      o.start(when);
      // a partial is inaudible once it has fallen ~70 dB: stop it there (the high ones ring for a second or two,
      // the note for many more) — most of a bell's cost was partials still running in silence
      const ringOut = when + bloom + tau * 8;
      o.stop(ringOut);
      naturalEnd.set(o, ringOut);
      sources.push(o);
    }
  }
  if (m.strike && m.strike > 0) {
    const n = ctx.createBufferSource();
    n.buffer = strikeNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(12000, freq * (m.strikeTone ?? 4));
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(m.strike * (0.3 + 0.7 * velocity), when);
    g.gain.setTargetAtTime(0, when + 0.001, 0.012);
    n.connect(bp).connect(g).connect(out);
    n.start(when);
    n.stop(when + 0.25);
    sources.push(n);
  }
}

/** Polyphonic subtractive synth voice; pitch always on the 432 Hz grid. */
/** The recorded zone that plays `note`: the nearest one (the lower on a tie). */
export function zoneFor(zones: SampleZone[], note: number): SampleZone | undefined {
  let best: SampleZone | undefined;
  for (const z of zones) if (!best || Math.abs(z.note - note) < Math.abs(best.note - note) || (Math.abs(z.note - note) === Math.abs(best.note - note) && z.note < best.note)) best = z;
  return best;
}

export function synthVoice(
  ctx: BaseAudioContext, dest: AudioNode, p: SynthParams, note: number, velocity: number, when: number,
  set: VoiceSet | null, buffers?: Map<string, AudioBuffer>, bpm = 120,
): Voice {
  const freq = midiToFreq(note, PROJECT_A4);
  const zone = p.sample ? zoneFor(p.sample.zones, note) : undefined;
  const recorded = zone ? buffers?.get(zone.assetId) : undefined;
  const amp = ctx.createGain();
  amp.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = p.resonance;
  const sources: AudioScheduledSourceNode[] = [];
  // LFO (restarts with the note): filter → detune of the filter, pitch → detune of every source, volume → a tremolo gain
  const lfo = p.lfo && p.lfo.depth > 0 ? p.lfo : null;
  let lfoOut: GainNode | null = null;
  const pitchTargets: AudioParam[] = [];
  if (lfo) {
    const o = ctx.createOscillator();
    o.type = lfo.wave;
    o.frequency.value = Math.max(0.01, Math.min(40, lfo.sync ? (lfo.sync * bpm) / 60 : lfo.rate));
    lfoOut = ctx.createGain();
    o.connect(lfoOut);
    o.start(when);
    sources.push(o);
  }
  if (lfo?.target === 'volume' && lfoOut) {
    const trem = ctx.createGain();
    trem.gain.value = 1 - lfo.depth / 2; // swings between 1 and 1 − depth
    lfoOut.gain.value = lfo.depth / 2;
    lfoOut.connect(trem.gain);
    filter.connect(trem).connect(amp).connect(dest);
  } else filter.connect(amp).connect(dest);
  if (lfo?.target === 'filter' && lfoOut) { lfoOut.gain.value = lfo.depth * 3600; lfoOut.connect(filter.detune); }
  if (lfo?.target === 'pitch' && lfoOut) lfoOut.gain.value = lfo.depth * 100;
  let sampleEnd = Infinity;
  if (p.sample) {
    // recorded instrument: the zone's sample, shifted from its note to this one (both on the 432 grid)
    if (zone && recorded) {
      const src = ctx.createBufferSource();
      src.buffer = recorded;
      src.playbackRate.value = Math.pow(2, (note - zone.note) / 12);
      if (zone.loopEnd && zone.loopStart !== undefined) { src.loop = true; src.loopStart = zone.loopStart; src.loopEnd = zone.loopEnd; }
      else sampleEnd = when + recorded.duration / src.playbackRate.value;
      const g = ctx.createGain();
      g.gain.value = 0.2 + 0.8 * velocity;
      pitchTargets.push(src.detune);
      src.connect(g).connect(filter);
      src.start(when);
      sources.push(src);
    } else sampleEnd = when; // not loaded yet: silent rather than a different sound
  }
  // FM: one sine modulator at ratio × f; its depth (in Hz, scaled per carrier) decays from index to sustainIndex
  let fmDepth: GainNode | null = null;
  if (!p.sample && !p.modes && p.fm && p.fm.index > 0) {
    const m = ctx.createOscillator();
    m.type = 'sine';
    m.frequency.value = freq * p.fm.ratio;
    fmDepth = ctx.createGain();
    const vel = 0.6 + 0.4 * velocity;
    fmDepth.gain.setValueAtTime(p.fm.index * vel, when);
    fmDepth.gain.setTargetAtTime(p.fm.sustainIndex * vel, when + 0.005, Math.max(0.01, p.fm.decay) / 3);
    m.connect(fmDepth);
    m.start(when);
    sources.push(m);
  }
  const add = (type: OscillatorType, f: number, detune: number, level: number) => {
    if (level <= 0) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    pitchTargets.push(o.detune);
    if (fmDepth) { const k = ctx.createGain(); k.gain.value = f; fmDepth.connect(k).connect(o.frequency); }
    const g = ctx.createGain();
    g.gain.value = level;
    o.connect(g).connect(filter);
    o.start(when);
    sources.push(o);
  };
  if (p.modes && !p.sample) {
    const buf = lfo?.target === 'pitch' ? undefined : bellBuffer(p.modes, note, velocity);
    if (buf) {
      const b = ctx.createBufferSource();
      b.buffer = buf;
      b.connect(filter);
      b.start(when);
      const e = when + buf.duration;
      b.stop(e); naturalEnd.set(b, e);
      sources.push(b);
    } else {
      bellPartials(ctx, filter, p.modes, freq, velocity, when, sources);
      void warmBell(p.modes, note, velocity); // ready for the next time
    }
  }
  else if (!p.sample) {
    add(p.wave, freq, 0, 1 - (p.wave2 !== 'none' ? p.mix2 * 0.5 : 0));
    if (p.wave2 !== 'none') add(p.wave2, freq * Math.pow(2, p.octave2), p.detune2, p.mix2);
    if (p.sub > 0) add('sine', freq / 2, 0, p.sub);
  }
  if (lfo?.target === 'pitch' && lfoOut) for (const d of pitchTargets) lfoOut.connect(d);
  const peak = p.sample ? p.gain : p.gain * (0.25 + 0.75 * velocity);
  const a = Math.max(0.002, p.attack), d = Math.max(0.01, p.decay);
  adsr(amp.gain, when, a, d, p.sustain, peak);
  const cutoff = Math.min(20000, p.cutoff);
  const fenv = Math.min(20000 - cutoff, p.filterEnv * (0.5 + 0.5 * velocity));
  if (fenv > 0) adsr(filter.frequency, when, a, d, p.sustain, fenv, cutoff);
  else filter.frequency.setValueAtTime(cutoff, when);

  const v: Voice = {
    end: sampleEnd,
    release(at) {
      const rel = Math.max(0.01, p.release);
      releaseParam(amp.gain, when, at, a, d, p.sustain, peak, rel);
      if (fenv > 0) releaseParam(filter.frequency, when, at, a, d, p.sustain, fenv, rel, cutoff);
      sources.forEach((o) => stopBy(o, at + rel + 0.05));
      v.end = Math.min(sampleEnd, at + rel + 0.05);
    },
    kill(now) {
      amp.gain.cancelScheduledValues(now);
      amp.gain.setTargetAtTime(0, now, 0.01);
      sources.forEach((o) => stopBy(o, now + 0.08));
      v.end = now + 0.08;
    },
  };
  return track(set, v, sources);
}

/** Melodic sampler: playback rate uses the sample's root note and source tuning. */
export function samplerVoice(
  ctx: BaseAudioContext, dest: AudioNode, p: SamplerParams, buffer: AudioBuffer, note: number, velocity: number,
  when: number, set: VoiceSet | null,
): Voice {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = samplerPlaybackRate(note, p.rootNote, p.sourceTuning, p.fineCents);
  const amp = ctx.createGain();
  const peak = p.gain * (0.2 + 0.8 * velocity);
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(peak, when + Math.max(0.001, p.attack));
  src.connect(amp).connect(dest);
  src.start(when);
  const a = Math.max(0.001, p.attack);
  const v: Voice = {
    end: when + buffer.duration / src.playbackRate.value,
    release(at) {
      const rel = Math.max(0.01, p.release);
      releaseParam(amp.gain, when, at, a, 0.01, 1, peak, rel);
      try { src.stop(at + rel + 0.02); } catch { /* */ }
      v.end = Math.min(v.end, at + rel + 0.02);
    },
    kill(now) {
      amp.gain.cancelScheduledValues(now);
      amp.gain.setTargetAtTime(0, now, 0.01);
      try { src.stop(now + 0.08); } catch { /* */ }
      v.end = now + 0.08;
    },
  };
  return track(set, v, [src]);
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < d.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = (seed / 0x3fffffff) - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}

/** Frequency for a pitched pad: root note on the 432 grid plus its tuning adjustment. */
export function padFreq(pad: DrumPad) {
  return midiToFreq(pad.rootNote, PROJECT_A4) * centsToRatio(pad.tuneCents);
}

/** One drum hit. Unpitched voices play as designed; pitched ones (tom/808, pitched samples) follow 432 tuning. */
export function drumHit(
  ctx: BaseAudioContext, dest: AudioNode, pad: DrumPad, velocity: number, when: number, set: VoiceSet | null,
  sample?: AudioBuffer | null, stretch = 1, bpm = 120,
): Voice {
  const out = ctx.createGain();
  out.gain.value = pad.gain * (0.3 + 0.7 * velocity);
  // the end of this drum's chain: its pan, then (in a choke group) a gate the next hit of the group closes
  let tail: AudioNode = dest;
  if (pad.pan && Math.abs(pad.pan) > 0.001) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pad.pan)); pn.connect(tail); tail = pn; }
  const gate = pad.choke ? ctx.createGain() : null;
  if (gate) { gate.connect(tail); tail = gate; }
  // per-drum effects sit between the voice and the channel; `post` lets a kill silence their tails too
  const fxList = activeFx(pad.fx);
  const post = fxList.length ? ctx.createGain() : null;
  if (post) post.connect(tail); else out.connect(tail);
  const sources: AudioScheduledSourceNode[] = [];
  const dec = Math.max(0.02, pad.decay);
  let end = when + dec + 0.05;

  const env = (g: GainNode, t: number, peak: number, decay: number, attack = 0.001) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };
  const noiseSrc = (filterType: BiquadFilterType, freq: number, q: number, peak: number, decay: number, t = when, to: AudioNode = out) => {
    const s = ctx.createBufferSource();
    s.buffer = noise(ctx);
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, peak, decay);
    s.connect(f).connect(g).connect(to);
    // deterministic noise phase per pad, so playback, exports and stems are sample-identical
    s.start(t, (pad.rootNote * 0.0371 + freq * 1e-5) % 0.5);
    s.stop(t + decay + 0.05);
    sources.push(s);
  };
  const tone = (type: OscillatorType, f0: number, f1: number, sweep: number, peak: number, decay: number, to: AudioNode = out) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, when);
    o.frequency.exponentialRampToValueAtTime(f1, when + sweep);
    const g = ctx.createGain();
    env(g, when, peak, decay);
    o.connect(g).connect(to);
    o.start(when);
    o.stop(when + decay + 0.05);
    sources.push(o);
  };

  // optional tanh saturation (level-matched) for shaped voices; returns where the voice should connect
  const driveTo = (drive?: number): AudioNode => {
    if (!drive) return out;
    const ws = ctx.createWaveShaper();
    const amt = 1 + drive * 8, n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(amt * x) / Math.tanh(amt); }
    ws.curve = curve; ws.oversample = '2x'; ws.connect(out);
    return ws;
  };
  // inharmonic square cluster (cymbal / hat / jingle body), high-passed
  const metal = (hp: number, peak: number, decay: number, t = when, ratio = 1, to: AudioNode = out) => {
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = ctx.createGain(); env(g, t, peak, decay);
    f.connect(g).connect(to);
    for (const r of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 40 * r * 2.17 * ratio;
      o.connect(f); o.start(t); o.stop(t + decay + 0.05); sources.push(o);
    }
    end = Math.max(end, t + decay + 0.05);
  };

  switch (pad.voice) {
    case 'kick': {
      const f = pad.pitched ? padFreq(pad) : DESIGNED_HZ.kick!;
      const k = pad.shape ?? {};
      let body: AudioNode = out;
      if (k.drive) { // saturation, level-matched
        const ws = ctx.createWaveShaper();
        const amt = 1 + k.drive * 8, n = 1024, curve = new Float32Array(n);
        for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(amt * x) / Math.tanh(amt); }
        ws.curve = curve; ws.oversample = '2x'; ws.connect(out); body = ws;
      }
      tone(k.wave ?? 'sine', f * (k.startRatio ?? 3.2), f, k.sweep ?? 0.07, k.drive ? 0.85 : 1, dec, body);
      noiseSrc('lowpass', k.clickHz ?? 2500, 0.5, k.click ?? 0.25, 0.012);
      if (k.knock) tone('sine', f * 4, f * 2, 0.015, 0.5 * k.knock, Math.min(0.09, dec), body);
      break;
    }
    case 'snare': {
      const f = pad.pitched ? padFreq(pad) : DESIGNED_HZ.snare!;
      const k = pad.shape ?? {}; // defaults reproduce the original snare
      let dst: AudioNode = out;
      if (k.drive) {
        const ws = ctx.createWaveShaper();
        const amt = 1 + k.drive * 8, n = 1024, curve = new Float32Array(n);
        for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(amt * x) / Math.tanh(amt); }
        ws.curve = curve; ws.oversample = '2x'; ws.connect(out); dst = ws;
      }
      const bodyDec = k.bodyDecay ?? Math.min(0.12, dec);
      tone(k.wave ?? 'triangle', f * (k.startRatio ?? 1.6), f, k.sweep ?? 0.03, (k.body ?? 0.55) * (k.drive ? 0.85 : 1), bodyDec, dst);
      if (k.ring) tone('sine', f * 2, f * 2, 0.01, k.ring, bodyDec * 1.3, dst); // an octave above: the same note, so it stays on the 432 grid
      noiseSrc(k.noiseType ?? 'highpass', k.noiseHz ?? 1600, k.noiseQ ?? 0.6, k.noise ?? 0.7, dec, when, dst);
      if (k.click) noiseSrc('bandpass', k.clickHz ?? 4000, 1, k.click, 0.006, when, dst);
      if (k.clap) {
        for (let i = 0; i < 3; i++) noiseSrc('bandpass', 1150, 1.2, 0.8 * k.clap, 0.012, when + i * 0.011, dst);
        noiseSrc('bandpass', 1150, 1.0, 0.65 * k.clap, dec * 0.8, when + 0.033, dst);
        end = Math.max(end, when + 0.033 + dec + 0.05);
      }
      break;
    }
    case 'clap': { // defaults reproduce the original clap: 3 bursts 11 ms apart, then the tail
      const k = pad.shape ?? {}, dst = driveTo(k.drive);
      const type = k.noiseType ?? 'bandpass', hz = k.noiseHz ?? 1150, lvl = k.noise ?? 1;
      const n = Math.max(1, Math.round(k.bursts ?? 3)), sp = k.spread ?? 0.011, tailAt = when + n * sp;
      for (let i = 0; i < n; i++) noiseSrc(type, hz, k.noiseQ ?? 1.2, 0.8 * lvl, 0.012, when + i * sp, dst);
      noiseSrc(type, hz, k.noiseQ ?? 1.0, 0.65 * lvl * (k.body ?? 1), dec, tailAt, dst);
      if (k.click) noiseSrc('bandpass', k.clickHz ?? 3000, 1.5, k.click, 0.006, when, dst);
      if (k.metal) metal(hz, 0.25 * k.metal, dec * 0.6, when, k.metalRatio ?? 1, dst);
      end = tailAt + dec + 0.05;
      break;
    }
    case 'hat':
    case 'openhat': { // defaults reproduce the original hats (high-passed noise)
      const k = pad.shape ?? {}, dst = driveTo(k.drive), open = pad.voice === 'openhat';
      const hz = k.noiseHz ?? (open ? 6800 : 7500);
      const lvl = (open ? 0.4 : 0.45) * (k.noise ?? 1);
      if (lvl > 0) noiseSrc(k.noiseType ?? 'highpass', hz, k.noiseQ ?? (open ? 0.7 : 0.8), lvl, dec, when, dst);
      if (k.metal) metal(Math.min(hz, 7000), 0.3 * k.metal, dec, when, k.metalRatio ?? 1, dst);
      if (k.click) noiseSrc('bandpass', k.clickHz ?? 8000, 1.5, k.click, 0.004, when, dst);
      break;
    }
    case 'shaker': { // defaults reproduce the original shaker: one band-passed noise shake, 20 ms attack
      const k = pad.shape ?? {}, dst = driveTo(k.drive);
      const att = k.attack ?? 0.02, n = Math.max(1, Math.round(k.bursts ?? 1)), sp = k.spread ?? 0.06;
      const shake = (t: number, peak: number) => {
        const s = ctx.createBufferSource();
        s.buffer = noise(ctx); s.loop = true;
        const f = ctx.createBiquadFilter(); f.type = k.noiseType ?? 'bandpass'; f.frequency.value = k.noiseHz ?? 6200; f.Q.value = k.noiseQ ?? 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + att);
        g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
        s.connect(f).connect(g).connect(dst);
        s.start(t); s.stop(t + att + dec + 0.08);
        sources.push(s);
      };
      // extra shakes (a flick back and forth) get quieter each time
      for (let i = 0; i < n; i++) shake(when + i * sp, 0.5 * (k.noise ?? 1) * Math.pow(0.7, i));
      if (k.metal) metal(5000, 0.2 * k.metal, dec, when, k.metalRatio ?? 1, dst); // jingles
      if (k.click) noiseSrc('bandpass', k.clickHz ?? 5000, 1.5, k.click, 0.005, when, dst);
      end = Math.max(end, when + (n - 1) * sp + att + dec + 0.08);
      break;
    }
    case 'tom': { // defaults reproduce the original tom: a sine dropping a fifth onto the note
      const f = padFreq(pad);
      const k = pad.shape ?? {}, dst = driveTo(k.drive);
      tone(k.wave ?? 'sine', f * (k.startRatio ?? 1.5), f, k.sweep ?? 0.05, (k.body ?? 0.9) * (k.drive ? 0.85 : 1), dec, dst);
      if (k.ring) tone('sine', f * 2, f * 2, 0.01, 0.4 * k.ring, dec * 0.6, dst); // octave overtone: same note, stays on the grid
      if (k.noise) noiseSrc(k.noiseType ?? 'bandpass', k.noiseHz ?? 1200, k.noiseQ ?? 0.8, 0.5 * k.noise, Math.min(0.08, dec), when, dst); // skin / shell
      if (k.click) noiseSrc('bandpass', k.clickHz ?? 3000, 1.2, k.click, 0.006, when, dst); // stick
      break;
    }
    case '808': {
      const f = padFreq(pad);
      const k = pad.shape ?? {}; // defaults reproduce the original 808
      const o = ctx.createOscillator();
      o.type = k.wave ?? 'sine';
      o.frequency.setValueAtTime(f * (k.startRatio ?? 2), when);
      o.frequency.exponentialRampToValueAtTime(f, when + (k.sweep ?? 0.04));
      const sh = ctx.createWaveShaper();
      const curve = new Float32Array(1024), amt = k.drive ? 1.8 + k.drive * 6 : 1.8, norm = k.drive ? Math.tanh(amt) : 1;
      for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(amt * x) / norm; }
      if (k.click) noiseSrc('lowpass', k.clickHz ?? 2500, 0.5, k.click, 0.012);
      if (k.knock) tone('sine', f * 4, f * 2, 0.015, 0.5 * k.knock, Math.min(0.09, dec)); // octave knock: same note
      sh.curve = curve;
      const g = ctx.createGain();
      env(g, when, 0.9, dec, 0.003);
      o.connect(sh).connect(g).connect(out);
      o.start(when); o.stop(when + dec + 0.05);
      sources.push(o);
      break;
    }
    // ---- acoustic kit: physically-inspired synthesized models ----
    case 'akick': {
      const f = pad.pitched ? padFreq(pad) : DESIGNED_HZ.akick!;
      tone('sine', f * 2.1, f, 0.045, 1, dec);
      tone('triangle', f * 1.5, f * 1.1, 0.03, 0.25, Math.min(0.12, dec));
      noiseSrc('bandpass', 3200, 0.8, 0.35, 0.008); // beater
      noiseSrc('lowpass', 600, 0.7, 0.18, 0.06); // shell
      break;
    }
    case 'asnare': {
      tone('triangle', 330, 180, 0.02, 0.45, 0.08);
      tone('sine', 220, 190, 0.02, 0.3, 0.06);
      noiseSrc('bandpass', 3500, 0.5, 0.75, dec); // wires
      noiseSrc('highpass', 7000, 0.5, 0.25, dec * 0.6);
      break;
    }
    case 'rim': {
      tone('square', 1720, 1650, 0.01, 0.35, dec);
      noiseSrc('bandpass', 2600, 2, 0.4, 0.012);
      break;
    }
    case 'ahat': case 'ride': case 'crash': {
      const cfg = { ahat: [8200, 0.35, 0.45], ride: [5200, 0.3, 0.3], crash: [4400, 0.45, 0.35] }[pad.voice];
      metal(cfg[0], cfg[1], dec);
      noiseSrc('highpass', cfg[0] * 0.9, 0.6, cfg[2], pad.voice === 'ride' ? dec * 0.35 : dec);
      if (pad.voice === 'ride') tone('sine', 2850, 2800, 0.05, 0.08, dec * 0.8); // bell
      break;
    }
    // ---- hand percussion: tuned membranes and idiophones ----
    case 'conga': case 'bongo': {
      const f = padFreq(pad);
      tone('sine', f * 1.12, f, 0.025, 0.9, dec);
      tone('sine', f * 1.5 * 1.05, f * 1.5, 0.02, 0.18, dec * 0.4); // second mode
      noiseSrc('bandpass', pad.voice === 'bongo' ? 4200 : 2600, 1.4, 0.35, 0.012); // hand slap
      break;
    }
    case 'djembe': {
      const f = padFreq(pad);
      tone('sine', f * 1.4, f, 0.03, 1, dec);
      noiseSrc('lowpass', 900, 0.8, 0.25, 0.05);
      noiseSrc('bandpass', 3000, 1.2, 0.3, 0.015);
      break;
    }
    case 'tambourine': {
      for (let i = 0; i < 3; i++) { metal(9000, 0.18 - i * 0.04, dec * (1 - i * 0.2), when + i * 0.012); }
      noiseSrc('bandpass', 9500, 1.2, 0.35, dec);
      break;
    }
    case 'clave': {
      const f = padFreq(pad);
      tone('sine', f, f, 0.01, 0.8, dec);
      break;
    }
    case 'cowbell': {
      const f = padFreq(pad);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 1.6; bp.Q.value = 2.5;
      const g = ctx.createGain(); env(g, when, 0.35, dec, 0.001);
      bp.connect(g).connect(out);
      for (const r of [1, 1.4835]) {
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f * r;
        o.connect(bp); o.start(when); o.stop(when + dec + 0.05); sources.push(o);
      }
      break;
    }
    case 'sample': {
      if (!sample) break;
      // `sample` is already rendered (pitch kept duration-independent, tempo-stretched by `stretch`)
      const s = ctx.createBufferSource();
      s.buffer = sample;
      const st = Math.max(0, (pad.start ?? 0) * stretch);
      const en = Math.min(sample.duration, pad.end != null ? pad.end * stretch : sample.duration);
      const dur = Math.max(0.005, en - st);
      const g = ctx.createGain();
      g.gain.setValueAtTime(1, when);
      g.gain.setValueAtTime(1, when + Math.max(0, dur - 0.006));
      g.gain.linearRampToValueAtTime(0, when + dur); // click-free slice end
      s.connect(g).connect(out);
      s.start(when, st, dur);
      sources.push(s);
      end = when + dur;
      break;
    }
  }
  if (post) {
    const [before, rev, after] = splitAtReverse(fxList);
    const revBuf = rev ? REVERSED.get(reverseKey(pad, before, bpm, ctx.sampleRate, stretch)) : undefined;
    if (!rev || !revBuf) end += applyPadFx(ctx, out, post, rev ? [...before, ...after] : fxList, when, end - when, bpm, sources, { to: dest, pan: pad.pan ?? 0 });
    else {
      // Reverse: the hit (through the effects above it) was rendered ahead and reversed; play its last `length`
      // seconds so it swells into the attack, blended with the forward hit by the intensity dial
      const amt = intensity(rev);
      const mid = ctx.createGain();
      let fwdEnd = end;
      if (amt < 0.999) { const fwd = ctx.createGain(); fwd.gain.value = 1 - amt; fwdEnd += applyPadFx(ctx, out, fwd, before, when, end - when, bpm, sources); fwd.connect(mid); }
      const L = Math.min(revBuf.duration, Math.max(0.02, param(rev, 'length')));
      const src = ctx.createBufferSource(); src.buffer = revBuf;
      const g = ctx.createGain(), peak = pad.gain * (0.3 + 0.7 * velocity) * amt, fade = param(rev, 'fade') * L;
      g.gain.setValueAtTime(fade > 0.002 ? 0 : peak, when);
      if (fade > 0.002) g.gain.linearRampToValueAtTime(peak, when + fade);
      src.connect(g).connect(mid);
      src.start(when, revBuf.duration - L, L); src.stop(when + L + 0.01);
      sources.push(src);
      const dryEnd = Math.max(fwdEnd, when + L);
      end = dryEnd + applyPadFx(ctx, mid, post, after, when, dryEnd - when, bpm, sources, { to: dest, pan: pad.pan ?? 0 });
    }
  }
  const v: Voice = {
    end,
    release() { /* one-shot */ },
    kill(now) {
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0, now, 0.01);
      if (post) { post.gain.cancelScheduledValues(now); post.gain.setTargetAtTime(0, now, 0.01); }
      sources.forEach((s) => { try { s.stop(now + 0.08); } catch { /* */ } });
      v.end = now + 0.08;
    },
  };
  if (gate) chokeGroup(dest, pad, when, gate);
  return track(set, v, sources);
}

/**
 * Choke groups: within one drum track, a hit of a drum in group N cuts off any other drum of group N that is still
 * ringing (a closed hi-hat stopping an open one). Hits are scheduled ahead of time, and not always in time order (an
 * export schedules clip by clip), so each hit both cuts the earlier hits of the other drums and is cut by any later
 * one already scheduled. The cut is a 12 ms fade on that hit's gate, so it never clicks. Keyed by the channel input,
 * so tracks (and playback vs export) never choke each other.
 */
const CHOKE_FADE = 0.012;
type ChokeHit = { pad: string; start: number; gate: GainNode; cutAt: number };
const chokes = new WeakMap<AudioNode, Map<number, ChokeHit[]>>();
/** Cut a hit at t — only ever earlier than a cut it already has, so two cuts never re-open it. */
function cutHit(h: ChokeHit, t: number) {
  if (t >= h.cutAt) return;
  h.cutAt = t;
  h.gate.gain.cancelScheduledValues(t);
  h.gate.gain.setValueAtTime(1, t);
  h.gate.gain.linearRampToValueAtTime(0, t + CHOKE_FADE);
}
function chokeGroup(dest: AudioNode, pad: DrumPad, when: number, gate: GainNode) {
  let groups = chokes.get(dest);
  if (!groups) { groups = new Map(); chokes.set(dest, groups); }
  const list = (groups.get(pad.choke!) ?? []).filter((e) => Math.abs(e.start - when) < 60); // forget old hits
  const me: ChokeHit = { pad: pad.id, start: when, gate, cutAt: Infinity };
  for (const e of list) {
    if (e.pad === pad.id) continue; // the same drum again does not choke itself
    if (e.start < when) cutHit(e, when);
    else if (e.start > when) cutHit(me, e.start);
  }
  list.push(me);
  groups.set(pad.choke!, list.slice(-64));
}

/** Metronome click (live playback only, never exported). */
export function click(ctx: BaseAudioContext, dest: AudioNode, when: number, accent: boolean) {
  const o = ctx.createOscillator();
  o.frequency.value = accent ? midiToFreq(93) : midiToFreq(81); // A6 / A5 on the 432 grid
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.3, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  o.connect(g).connect(dest);
  o.start(when); o.stop(when + 0.06);
}
