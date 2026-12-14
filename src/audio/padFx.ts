import type { PadFx } from '../core/types';
import { CHOP_BEATS, DROP_SEMIS, ECHO_BEATS, HARMONY_SEMIS, SYNC_BEATS, cutoffHz, fxTail, intensity, noteHz, param, resonatorQ } from '../core/padFx';

/**
 * Sound effects, built per drum hit / note / audio clip: voice → the effects that are on, in chain order → channel. The same code runs live and in
 * the offline export, so what you hear is what you export. Tuned effects (Resonator, Ring, Pitch Drop) use the
 * 432 grid (see core/padFx).
 */

// ---- the bit/rate crusher needs an AudioWorklet (sample-and-hold); until it is loaded, bits only (wave shaper)
const ready = new WeakSet<BaseAudioContext>();
const loading = new WeakMap<BaseAudioContext, Promise<void>>();
export function ensurePadFxWorklet(ctx: BaseAudioContext): Promise<void> {
  if (!ctx.audioWorklet) return Promise.resolve();
  let p = loading.get(ctx);
  if (!p) {
    p = ctx.audioWorklet.addModule('/padfx-worklet.js').then(() => { ready.add(ctx); }).catch(() => { /* bits-only fallback */ });
    loading.set(ctx, p);
  }
  return p;
}

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const hissCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function hiss(ctx: BaseAudioContext) {
  let b = hissCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0), r = seeded(777);
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    hissCache.set(ctx, b);
  }
  return b;
}
const crackleCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function crackle(ctx: BaseAudioContext) {
  let b = crackleCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0), r = seeded(4242);
    for (let i = 0; i < d.length; i++) {
      if (r() < 18 / ctx.sampleRate) { // ~18 pops a second, each a tiny decaying click
        const a = (0.3 + 0.7 * r()) * (r() < 0.5 ? -1 : 1), len = 8 + Math.floor(r() * 40);
        for (let k = 0; k < len && i + k < d.length; k++) d[i + k] += a * Math.exp(-k / (len / 4)) * (k % 2 ? -0.6 : 1);
      }
    }
    crackleCache.set(ctx, b);
  }
  return b;
}
const irCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
function impulse(ctx: BaseAudioContext, size: number, damp: number) {
  const key = `${size.toFixed(2)}|${damp.toFixed(2)}`;
  let m = irCache.get(ctx);
  if (!m) { m = new Map(); irCache.set(ctx, m); }
  let b = m.get(key);
  if (!b) {
    const sr = ctx.sampleRate, len = Math.ceil((0.3 + size * 3.7) * sr);
    b = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), r = seeded(99 + c * 31);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const k = 0.05 + 0.9 * (1 - damp * t); // darker as it decays (damping)
        lp += k * ((r() * 2 - 1) - lp);
        d[i] = lp * Math.pow(1 - t, 2) * Math.exp(-4 * t);
      }
    }
    m.set(key, b);
  }
  return b;
}
const curves = new Map<string, Float32Array>();
function shaper(kind: 'warm' | 'hard' | 'fuzz' | 'bits', amt: number): Float32Array {
  const key = `${kind}|${amt.toFixed(3)}`;
  let c = curves.get(key);
  if (!c) {
    const n = kind === 'bits' ? 65536 : 2048;
    c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      if (kind === 'warm') c[i] = Math.tanh(amt * x) / Math.tanh(amt);
      else if (kind === 'hard') c[i] = Math.max(-1, Math.min(1, amt * x));
      else if (kind === 'fuzz') c[i] = x >= 0 ? Math.tanh(amt * x) : 0.8 * Math.tanh(1.6 * amt * x);
      else { const q = Math.pow(2, amt - 1); c[i] = Math.round(x * q) / q; }
    }
    curves.set(key, c);
  }
  return c;
}

/**
 * Connect `input` through the pad's effects to `dest`. `dur` is how long the dry hit lasts; sources created here
 * (LFOs, noise) are pushed to `sources` so a voice kill stops them. Returns the extra seconds of tail.
 */
// ---- shared reverb / echo: a Space or Echo at the end of a chain is linear, so every hit of a drum (or note of a track)
// can feed ONE shared reverb/echo instead of building its own — the same sound for a fraction of the CPU (a convolver
// per snare hit was the main cause of crackles with busy patterns). The dry part stays per hit (stops and chokes as
// before); the shared tails are cleared when playback stops.
interface SharedBus { input: GainNode; out: GainNode }
const sharedBuses = new WeakMap<BaseAudioContext, Map<string, SharedBus>>();
const nodeIds = new WeakMap<AudioNode, number>();
let nextNodeId = 1;
function sharedBus(ctx: BaseAudioContext, to: AudioNode, pan: number, key: string, build: (input: GainNode, out: GainNode) => void): SharedBus {
  let m = sharedBuses.get(ctx);
  if (!m) { m = new Map(); sharedBuses.set(ctx, m); }
  let id = nodeIds.get(to);
  if (!id) { id = nextNodeId++; nodeIds.set(to, id); }
  const k = `${id}|${pan.toFixed(3)}|${key}`;
  let bus = m.get(k);
  if (bus) { m.delete(k); m.set(k, bus); return bus; } // most recently used last
  const input = ctx.createGain(), out = ctx.createGain();
  build(input, out);
  if (Math.abs(pan) > 0.001) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(pn).connect(to); }
  else out.connect(to);
  bus = { input, out };
  m.set(k, bus);
  if (m.size > 48) { const [oldK, old] = m.entries().next().value!; m.delete(oldK); try { old.out.disconnect(); } catch { /* */ } }
  return bus;
}
/** Playback stopped (or the mix was rebuilt): fade out and drop every shared reverb/echo, so no tail rings on. */
export function resetSharedFx(ctx: BaseAudioContext) {
  const m = sharedBuses.get(ctx);
  if (!m || !m.size) return;
  const now = ctx.currentTime;
  for (const b of m.values()) {
    b.out.gain.cancelScheduledValues(now); b.out.gain.setTargetAtTime(0, now, 0.01);
    setTimeout(() => { try { b.out.disconnect(); b.input.disconnect(); } catch { /* */ } }, 200);
  }
  m.clear();
}
/** How many shared reverb/echo buses exist (tests). */
export function sharedFxCount(ctx: BaseAudioContext) { return sharedBuses.get(ctx)?.size ?? 0; }

export function applyPadFx(
  ctx: BaseAudioContext, input: AudioNode, dest: AudioNode, list: PadFx[], when: number, dur: number, bpm: number, sources: AudioScheduledSourceNode[],
  share?: { to: AudioNode; pan?: number },
): number {
  const active = list.filter((f) => f.on !== false); // callers pass activeFx (chain order)
  const tail = active.reduce((t, f) => t + fxTail(f, bpm), 0);
  const stopAt = when + dur + tail + 0.15;
  const osc = (type: OscillatorType, hz: number) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.start(when); o.stop(stopAt); sources.push(o); return o;
  };
  const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const biquad = (type: BiquadFilterType, f: number, q = 0.707, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, ctx.sampleRate * 0.45); b.Q.value = q; b.gain.value = g; return b; };
  /** dry + wet mix: returns the summing node */
  const mixed = (src: AudioNode, wetIn: AudioNode, wetOut: AudioNode, mix: number, dryLevel = 1 - mix) => {
    const sum = gain(1);
    if (dryLevel > 0) src.connect(gain(dryLevel)).connect(sum);
    src.connect(wetIn); wetOut.connect(gain(mix)).connect(sum);
    return sum;
  };

  let node: AudioNode = input;
  for (let fi = 0; fi < active.length; fi++) {
    const fx = active[fi];
    const P = (k: string) => param(fx, k);
    const dry = node;
    // the last effect a Space or Echo: send the wet part to a shared one, keep the dry part per hit
    if (share && fi === active.length - 1 && (fx.type === 'space' || fx.type === 'echo')) {
      const mix = P('mix');
      const key = fx.type === 'space' ? `space|${P('size')}|${P('damp')}|${P('predelay')}`
        : `echo|${(ECHO_BEATS[Math.round(P('time'))] ?? 0.5) * 60 / bpm}|${P('tone')}|${P('feedback')}`;
      const bus = sharedBus(ctx, share.to, share.pan ?? 0, key, (inp, out) => {
        if (fx.type === 'space') {
          const pre = ctx.createDelay(0.2); pre.delayTime.value = P('predelay') / 1000;
          const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, P('size'), P('damp'));
          const makeup = gain(4);
          inp.connect(pre).connect(conv).connect(makeup).connect(out);
        } else {
          const dt = (ECHO_BEATS[Math.round(P('time'))] ?? 0.5) * 60 / bpm;
          const d = ctx.createDelay(4); d.delayTime.value = Math.min(4, dt);
          const lp = biquad('lowpass', 800 + P('tone') * 14000);
          const fb = gain(Math.min(0.95, P('feedback')));
          inp.connect(d); d.connect(lp).connect(fb).connect(d);
          lp.connect(out);
        }
      });
      // the intensity dial blends (1 − amt)·in + amt·effect, the effect being dryLevel·in + mix·wet
      const amt = intensity(fx);
      if (amt * mix > 0) node.connect(gain(amt * mix)).connect(bus.input);
      const dryLevel = fx.type === 'space' ? 1 - mix * 0.4 : 1;
      const sum = gain(1 - amt + amt * dryLevel); node.connect(sum); node = sum;
      continue;
    }
    switch (fx.type) {
      case 'reverse': break; // drumHit plays the reversed hit (see splitAtReverse); a second Reverse does nothing
      case 'tone': {
        let n: AudioNode = node;
        if (P('drive') > 0.01) { const ws = ctx.createWaveShaper(); ws.curve = shaper('warm', 1 + P('drive') * 6) as Float32Array<ArrayBuffer>; ws.oversample = '2x'; n.connect(ws); n = ws; }
        const mode = Math.round(P('mode'));
        const f = biquad(mode === 1 ? 'highpass' : mode === 2 ? 'bandpass' : 'lowpass', cutoffHz(P('cutoff')), mode === 2 ? 0.6 + P('reso') * 10 : 0.5 + P('reso') * 17);
        n.connect(f);
        node = f;
        if (mode === 2) { const g = gain(1 + P('reso') * 2); f.connect(g); node = g; } // band-pass is quiet: make up
        break;
      }
      case 'crush': {
        let wet: AudioNode;
        const hold = Math.max(1, Math.round(ctx.sampleRate / (P('rate') * 1000)));
        if (ready.has(ctx)) {
          wet = new AudioWorkletNode(ctx, 'pad-crush', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { bits: P('bits'), hold, until: stopAt } });
        } else { const ws = ctx.createWaveShaper(); ws.curve = shaper('bits', Math.round(P('bits'))) as Float32Array<ArrayBuffer>; wet = ws; }
        node = mixed(node, wet, wet, P('mix'));
        break;
      }
      case 'drive': {
        const t = Math.round(P('type')), a = P('amount');
        const ws = ctx.createWaveShaper();
        ws.curve = shaper(t === 0 ? 'warm' : t === 1 ? 'hard' : 'fuzz', t === 0 ? 1 + a * 5 : t === 1 ? 1 + a * 12 : 1 + a * 9) as Float32Array<ArrayBuffer>;
        ws.oversample = '4x';
        const lp = biquad('lowpass', 1500 + P('tone') * 16000);
        const g = gain(t === 0 ? 1 : 1 / (1 + a * 0.8));
        node.connect(ws).connect(lp).connect(g);
        node = g;
        break;
      }
      case 'vinyl': {
        const age = P('age'), wob = P('wobble');
        const d = ctx.createDelay(0.05); d.delayTime.value = 0.008;
        if (wob > 0.01) {
          const slow = osc('sine', 0.55), fast = osc('sine', 6.3);
          slow.connect(gain(0.0018 * wob)).connect(d.delayTime);
          fast.connect(gain(0.00025 * wob)).connect(d.delayTime);
        }
        const hp = biquad('highpass', 20 + age * 180), lp = biquad('lowpass', 16000 - age * 12500);
        node.connect(d).connect(hp).connect(lp);
        const sum = gain(1); lp.connect(sum);
        const noiseFor = (buf: AudioBuffer, level: number, filt: BiquadFilterNode, offset: number) => {
          if (level <= 0.001) return;
          const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(level, when + 0.005);
          g.gain.setValueAtTime(level, when + dur); g.gain.linearRampToValueAtTime(0, when + dur + 0.04);
          s.connect(filt).connect(g).connect(sum);
          s.start(when, offset); s.stop(when + dur + 0.06); sources.push(s);
        };
        noiseFor(crackle(ctx), P('crackle') * 0.45, biquad('bandpass', 2500, 0.7), 0.37);
        noiseFor(hiss(ctx), P('hiss') * 0.05, biquad('highpass', 1800), 0.11);
        node = sum;
        break;
      }
      case 'resonator': {
        const f = noteHz(Math.round(P('note'))), q = resonatorQ(P('decay')), H = Math.round(P('harmonics'));
        const bank = gain(Math.sqrt(q) * 0.6);
        for (let h = 1; h <= H; h++) {
          if (f * h > ctx.sampleRate * 0.45) break;
          const b = biquad('bandpass', f * h, q); const g = gain(1 / h);
          node.connect(b).connect(g).connect(bank);
        }
        node = mixed(node, bank, bank, P('mix'), 1 - P('mix') * 0.5);
        break;
      }
      case 'ring': {
        const r = ctx.createGain(); r.gain.value = 0;
        osc('sine', noteHz(Math.round(P('note')))).connect(r.gain);
        node = mixed(node, r, r, P('mix'));
        break;
      }
      case 'space': {
        const pre = ctx.createDelay(0.2); pre.delayTime.value = P('predelay') / 1000;
        const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, P('size'), P('damp'));
        const makeup = gain(4); // a normalised impulse is ~12 dB under the dry hit
        pre.connect(conv).connect(makeup);
        node = mixed(node, pre, makeup, P('mix'), 1 - P('mix') * 0.4);
        break;
      }
      case 'echo': {
        const dt = (ECHO_BEATS[Math.round(P('time'))] ?? 0.5) * 60 / bpm;
        const d = ctx.createDelay(4); d.delayTime.value = Math.min(4, dt);
        const lp = biquad('lowpass', 800 + P('tone') * 14000);
        const fb = gain(Math.min(0.95, P('feedback')));
        d.connect(lp).connect(fb).connect(d);
        node = mixed(node, d, lp, P('mix'), 1);
        break;
      }
      case 'motion': {
        const t = Math.round(P('type')), depth = P('depth'), lfo = osc('sine', P('rate'));
        let wetIn: AudioNode, wetOut: AudioNode;
        if (t === 2) { // phaser: 4 swept all-pass stages
          const stages = [0, 1, 2, 3].map(() => biquad('allpass', 900, 0.7));
          stages.reduce((a, b) => (a.connect(b), b));
          const amt = gain(700 * depth); lfo.connect(amt);
          stages.forEach((s) => amt.connect(s.frequency));
          wetIn = stages[0]; wetOut = stages[3];
        } else {
          const base = t === 1 ? 0.005 : 0.016, swing = t === 1 ? 0.0035 * depth : 0.007 * depth;
          const d = ctx.createDelay(0.05); d.delayTime.value = base;
          lfo.connect(gain(swing)).connect(d.delayTime);
          if (t === 1) d.connect(gain(0.6)).connect(d); // flanger feedback
          wetIn = d; wetOut = d;
        }
        node = mixed(node, wetIn, wetOut, P('mix') * 0.5 + 0.0, 1 - P('mix') * 0.5);
        break;
      }
      case 'punch': {
        const a = P('attack'), s = P('sustain');
        const ag = ctx.createGain();
        if (a > 0.01) { ag.gain.setValueAtTime(1 + a * 1.5, when); ag.gain.setTargetAtTime(1, when + 0.006, 0.012); }
        else if (a < -0.01) { ag.gain.setValueAtTime(1 + a * 0.85, when); ag.gain.linearRampToValueAtTime(1, when + 0.03); }
        node.connect(ag);
        let n: AudioNode = ag;
        if (s > 0.01) {
          const c = ctx.createDynamicsCompressor();
          c.threshold.value = -20 - s * 20; c.ratio.value = 3 + s * 5; c.knee.value = 6; c.attack.value = 0.01; c.release.value = 0.15;
          n.connect(c); n = c;
        } else if (s < -0.01) {
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(1, when + 0.03); sg.gain.setTargetAtTime(0, when + 0.03, 0.012 + (1 + s) * 0.35);
          n.connect(sg); n = sg;
        }
        const lo = biquad('lowshelf', 120, 0.707, P('low')), mid = biquad('peaking', 1000, 0.8, P('mid')), hi = biquad('highshelf', 6000, 0.707, P('high'));
        n.connect(lo).connect(mid).connect(hi);
        node = hi;
        break;
      }
      case 'drop': {
        const st = DROP_SEMIS[Math.round(P('amount'))] ?? 12;
        const a = Number.isFinite(st) ? 1 - Math.pow(2, -st / 12) : 1; // slope of the delay line = how far the pitch falls
        const t0 = when + P('start'), L = Math.max(0.02, P('length'));
        const total = dur + 1;
        const d = ctx.createDelay(Math.max(1, a * total + 0.5));
        const N = 64, curve = new Float32Array(N);
        for (let i = 0; i < N; i++) { const tau = (i / (N - 1)) * L; curve[i] = (a * tau * tau) / (2 * L); }
        d.delayTime.setValueAtTime(0, when);
        d.delayTime.setValueCurveAtTime(curve, t0, L);
        const out = ctx.createGain();
        if (a >= 1) { out.gain.setValueAtTime(1, t0 + L * 0.85); out.gain.linearRampToValueAtTime(0, t0 + L); } // the tape has stopped
        else d.delayTime.linearRampToValueAtTime(curve[N - 1] + a * Math.max(0, when + total - t0 - L), when + total); // then held at the lower note
        node.connect(d).connect(out);
        node = out;
        break;
      }
      case 'swell': {
        const T = Math.max(0.01, P('time')), c = Math.round(P('curve')), from = P('from');
        const g = ctx.createGain();
        if (c === 0) { g.gain.setValueAtTime(from, when); g.gain.linearRampToValueAtTime(1, when + T); }
        else {
          const N = 48, curve = new Float32Array(N);
          for (let i = 0; i < N; i++) { const x = i / (N - 1); const y = c === 1 ? x * x * x : 1 - Math.pow(1 - x, 3); curve[i] = from + (1 - from) * y; }
          g.gain.setValueAtTime(from, when); g.gain.setValueCurveAtTime(curve, when, T);
        }
        node.connect(g); node = g;
        break;
      }
      case 'compress': {
        const c = ctx.createDynamicsCompressor();
        c.threshold.value = P('threshold'); c.ratio.value = P('ratio'); c.knee.value = 6;
        c.attack.value = P('attack') / 1000; c.release.value = P('release') / 1000;
        const g = gain(Math.pow(10, P('makeup') / 20));
        node.connect(c).connect(g); node = g;
        break;
      }
      case 'octave': case 'harmony': {
        let semis: number[];
        if (fx.type === 'octave') { const m = Math.round(P('mode')); semis = m === 0 ? [-12] : m === 1 ? [12] : m === 2 ? [-12, 12] : [-12, -24]; }
        else { semis = [HARMONY_SEMIS[Math.round(P('voice1'))] ?? 7]; const v2 = Math.round(P('voice2')); if (v2 > 0) semis.push(HARMONY_SEMIS[v2 - 1] ?? 12); }
        if (!ready.has(ctx)) break; // needs the worklet: until it loads, the effect is silent rather than wrong
        const sh = new AudioWorkletNode(ctx, 'pad-shift', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
          processorOptions: { ratios: semis.map((s) => Math.pow(2, s / 12)), levels: semis.map(() => 1 / Math.sqrt(semis.length)), until: stopAt, window: 0.06 } });
        const sum = gain(1);
        node.connect(gain(P('dry'))).connect(sum);
        node.connect(sh).connect(gain(P('level'))).connect(sum);
        node = sum;
        break;
      }
      case 'vibrato': {
        const rate = P('rate'), cents = P('depth');
        const A = (Math.pow(2, cents / 1200) - 1) / (2 * Math.PI * rate); // delay swing for ±cents at this rate
        const d = ctx.createDelay(0.1); d.delayTime.value = A + 0.002;
        const depth = ctx.createGain();
        depth.gain.setValueAtTime(0, when);
        depth.gain.linearRampToValueAtTime(0, when + P('delay'));
        depth.gain.linearRampToValueAtTime(A, when + P('delay') + 0.3);
        osc('sine', rate).connect(depth).connect(d.delayTime);
        node.connect(d); node = d;
        break;
      }
      case 'tremolo': {
        const step = (SYNC_BEATS[Math.round(P('rate'))] ?? 0.5) * 60 / bpm, depth = P('depth'), sh = Math.round(P('shape'));
        const g = ctx.createGain(); g.gain.value = 1 - depth / 2;
        const lfo = osc(sh === 0 ? 'sine' : sh === 1 ? 'triangle' : 'square', 1 / step);
        lfo.connect(gain(depth / 2)).connect(g.gain);
        node.connect(g); node = g;
        break;
      }
      case 'autofilter': {
        const m = Math.round(P('mode')), T = (SYNC_BEATS[Math.round(P('rate'))] ?? 1) * 60 / bpm, range = P('range') * 1200;
        const f = biquad('lowpass', cutoffHz(P('cutoff')), 0.7 + P('reso') * 14);
        if (m === 0) osc('sine', 1 / T).connect(gain(range / 2)).connect(f.detune);
        else {
          const a = m === 1 ? -range / 2 : range / 2;
          f.detune.setValueAtTime(a, when);
          f.detune.linearRampToValueAtTime(-a, when + T);
        }
        const mk = gain(1 + P('reso') * 0.6);
        node.connect(f).connect(mk); node = mk;
        break;
      }
      case 'chop': {
        const m = Math.round(P('mode')), depth = P('depth');
        const step = (CHOP_BEATS[Math.round(P('rate'))] ?? 0.25) * 60 / bpm;
        let n: AudioNode = node;
        if (m === 0 || m === 2) {
          const g = ctx.createGain(); g.gain.value = 1 - depth / 2;
          osc('square', 1 / (2 * step)).connect(gain(depth / 2)).connect(g.gain);
          n.connect(g); n = g;
        }
        if (m === 1 || m === 2) {
          const p = ctx.createStereoPanner();
          osc(m === 2 ? 'square' : 'sine', 1 / (4 * step)).connect(gain(depth)).connect(p.pan);
          n.connect(p); n = p;
        }
        node = n;
        break;
      }
    }
    // intensity dial: blend the effect with what went into it
    const amt = intensity(fx);
    if (amt < 0.999 && node !== dry) {
      const sum = gain(1);
      dry.connect(gain(1 - amt)).connect(sum);
      node.connect(gain(amt)).connect(sum);
      node = sum;
    }
  }
  node.connect(dest);
  return tail;
}
