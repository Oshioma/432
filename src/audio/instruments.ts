import { centsToRatio, midiToFreq, referenceFor, samplerPlaybackRate, PROJECT_A4 } from '../core/tuning';
import type { DrumPad, SamplerParams, SynthParams } from '../core/types';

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
  param.cancelScheduledValues(at);
  param.setValueAtTime(v, at);
  param.linearRampToValueAtTime(floor, at + rel);
}

/** Polyphonic subtractive synth voice; pitch always on the 432 Hz grid. */
export function synthVoice(
  ctx: BaseAudioContext, dest: AudioNode, p: SynthParams, note: number, velocity: number, when: number,
  set: VoiceSet | null,
): Voice {
  const freq = midiToFreq(note, PROJECT_A4);
  const amp = ctx.createGain();
  amp.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = p.resonance;
  filter.connect(amp).connect(dest);
  const sources: OscillatorNode[] = [];
  const add = (type: OscillatorType, f: number, detune: number, level: number) => {
    if (level <= 0) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.value = level;
    o.connect(g).connect(filter);
    o.start(when);
    sources.push(o);
  };
  add(p.wave, freq, 0, 1 - (p.wave2 !== 'none' ? p.mix2 * 0.5 : 0));
  if (p.wave2 !== 'none') add(p.wave2, freq * Math.pow(2, p.octave2), p.detune2, p.mix2);
  if (p.sub > 0) add('sine', freq / 2, 0, p.sub);
  const peak = p.gain * (0.25 + 0.75 * velocity);
  const a = Math.max(0.002, p.attack), d = Math.max(0.01, p.decay);
  adsr(amp.gain, when, a, d, p.sustain, peak);
  const cutoff = Math.min(20000, p.cutoff);
  const fenv = Math.min(20000 - cutoff, p.filterEnv * (0.5 + 0.5 * velocity));
  if (fenv > 0) adsr(filter.frequency, when, a, d, p.sustain, fenv, cutoff);
  else filter.frequency.setValueAtTime(cutoff, when);

  const v: Voice = {
    end: Infinity,
    release(at) {
      const rel = Math.max(0.01, p.release);
      releaseParam(amp.gain, when, at, a, d, p.sustain, peak, rel);
      if (fenv > 0) releaseParam(filter.frequency, when, at, a, d, p.sustain, fenv, rel, cutoff);
      sources.forEach((o) => o.stop(at + rel + 0.05));
      v.end = at + rel + 0.05;
    },
    kill(now) {
      amp.gain.cancelScheduledValues(now);
      amp.gain.setTargetAtTime(0, now, 0.01);
      sources.forEach((o) => { try { o.stop(now + 0.08); } catch { /* already stopped */ } });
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
  sample?: AudioBuffer | null, stretch = 1,
): Voice {
  const out = ctx.createGain();
  out.gain.value = pad.gain * (0.3 + 0.7 * velocity);
  out.connect(dest);
  const sources: AudioScheduledSourceNode[] = [];
  const dec = Math.max(0.02, pad.decay);
  let end = when + dec + 0.05;

  const env = (g: GainNode, t: number, peak: number, decay: number, attack = 0.001) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };
  const noiseSrc = (filterType: BiquadFilterType, freq: number, q: number, peak: number, decay: number, t = when) => {
    const s = ctx.createBufferSource();
    s.buffer = noise(ctx);
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, peak, decay);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.5);
    s.stop(t + decay + 0.05);
    sources.push(s);
  };
  const tone = (type: OscillatorType, f0: number, f1: number, sweep: number, peak: number, decay: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, when);
    o.frequency.exponentialRampToValueAtTime(f1, when + sweep);
    const g = ctx.createGain();
    env(g, when, peak, decay);
    o.connect(g).connect(out);
    o.start(when);
    o.stop(when + decay + 0.05);
    sources.push(o);
  };

  switch (pad.voice) {
    case 'kick': {
      const f = pad.pitched ? padFreq(pad) : 48;
      tone('sine', f * 3.2, f, 0.07, 1, dec);
      noiseSrc('lowpass', 2500, 0.5, 0.25, 0.012);
      break;
    }
    case 'snare': {
      const f = pad.pitched ? padFreq(pad) : 185;
      tone('triangle', f * 1.6, f, 0.03, 0.55, Math.min(0.12, dec));
      noiseSrc('highpass', 1600, 0.6, 0.7, dec);
      break;
    }
    case 'clap': {
      for (let i = 0; i < 3; i++) noiseSrc('bandpass', 1150, 1.2, 0.8, 0.012, when + i * 0.011);
      noiseSrc('bandpass', 1150, 1.0, 0.65, dec, when + 0.033);
      end = when + 0.033 + dec + 0.05;
      break;
    }
    case 'hat': noiseSrc('highpass', 7500, 0.8, 0.45, dec); break;
    case 'openhat': noiseSrc('highpass', 6800, 0.7, 0.4, dec); break;
    case 'shaker': {
      const s = ctx.createBufferSource();
      s.buffer = noise(ctx); s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 6200; f.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(0.5, when + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.02 + dec);
      s.connect(f).connect(g).connect(out);
      s.start(when); s.stop(when + dec + 0.08);
      sources.push(s);
      break;
    }
    case 'tom': {
      const f = padFreq(pad);
      tone('sine', f * 1.5, f, 0.05, 0.9, dec);
      break;
    }
    case '808': {
      const f = padFreq(pad);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * 2, when);
      o.frequency.exponentialRampToValueAtTime(f, when + 0.04);
      const sh = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(1.8 * x); }
      sh.curve = curve;
      const g = ctx.createGain();
      env(g, when, 0.9, dec, 0.003);
      o.connect(sh).connect(g).connect(out);
      o.start(when); o.stop(when + dec + 0.05);
      sources.push(o);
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
  const v: Voice = {
    end,
    release() { /* one-shot */ },
    kill(now) {
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0, now, 0.01);
      sources.forEach((s) => { try { s.stop(now + 0.08); } catch { /* */ } });
      v.end = now + 0.08;
    },
  };
  return track(set, v, sources);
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
