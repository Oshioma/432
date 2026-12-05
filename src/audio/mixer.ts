import { audibleTrackIds } from '../core/schedule';
import { activeLanes, valueAt } from '../core/automation';
import type { AutomationParam, Project, Track } from '../core/types';
import { defaultFx } from '../core/migrate';

/**
 * Mixer graph shared by live playback, WAV export and stems:
 *   channel: input → EQ (low shelf · peak · high shelf) → compressor (wet/dry bypass) → makeup → volume → pan → mute/solo gate → master
 *                                                                                       └→ reverb send / delay send (post-fader)
 *   buses:   shared reverb (generated impulse) and tempo-synced delay return into the master
 *   master:  volume → limiter → output (clip detection measures before the limiter)
 * With all FX at their defaults the graph is sample-identical to the original gain/pan/gate chain.
 */
export interface Channel {
  input: GainNode; eqLow: BiquadFilterNode; eqMid: BiquadFilterNode; eqHigh: BiquadFilterNode;
  comp: DynamicsCompressorNode; compWet: GainNode; compDry: GainNode; makeup: GainNode;
  vol: GainNode; pan: StereoPannerNode; gate: GainNode; sendRev: GainNode; sendDel: GainNode; meter: AnalyserNode | null;
}

export interface MixGraph {
  ctx: BaseAudioContext;
  /** master bus input (instruments of the metronome / reference also connect here) */
  master: GainNode;
  masterVol: GainNode;
  limiter: DynamicsCompressorNode;
  preMeter: AnalyserNode | null;
  reverbIn: GainNode; convolver: ConvolverNode; delayIn: GainNode; delay: DelayNode; feedback: GainNode;
  channels: Map<string, Channel>;
  meters: boolean;
  irKey: string;
}
export type Mixer = Map<string, Channel>;

let ceilCache: Float32Array<ArrayBuffer> | null = null;
function ceilingCurve(): Float32Array<ArrayBuffer> {
  if (ceilCache) return ceilCache;
  const n = 8193, c = new Float32Array(n), k = 0.9;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= k ? a : k + (1 - k) * Math.tanh((a - k) / (1 - k)));
  }
  return (ceilCache = c);
}

function impulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.max(1, Math.round(sr * seconds));
  const b = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let seed = 1234567 + ch * 7919; // deterministic: playback and export use the same tail
    for (let i = 0; i < n; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const t = i / sr;
      const pre = t < 0.012 ? t / 0.012 : 1;
      d[i] = ((seed / 0x3fffffff) - 1) * Math.pow(1 - i / n, 2.2) * Math.exp(-t * 1.2) * pre;
    }
  }
  return b;
}

export function createMixGraph(ctx: BaseAudioContext, dest: AudioNode, p: Project | null, meters = false): MixGraph {
  const master = ctx.createGain();
  master.gain.value = 1;
  const masterVol = ctx.createGain();
  masterVol.gain.value = p?.master?.volume ?? 0.8;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -4; limiter.knee.value = 4; limiter.ratio.value = 16; limiter.attack.value = 0.002; limiter.release.value = 0.15;
  // the compressor-style limiter can overshoot on fast transients: a ceiling stage (exact identity below
  // −0.9 dBFS, smooth knee up to 0 dBFS) guarantees exported and played samples never exceed full scale
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = ceilingCurve();
  master.connect(masterVol).connect(limiter).connect(ceiling).connect(dest);
  let preMeter: AnalyserNode | null = null;
  if (meters) { preMeter = ctx.createAnalyser(); preMeter.fftSize = 1024; masterVol.connect(preMeter); }
  const reverbIn = ctx.createGain();
  const convolver = ctx.createConvolver();
  const decay = p?.master?.reverbDecay ?? 2.2;
  convolver.buffer = impulse(ctx, decay);
  reverbIn.connect(convolver).connect(master);
  const delayIn = ctx.createGain();
  const delay = ctx.createDelay(4);
  const feedback = ctx.createGain();
  const damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 5000;
  delayIn.connect(delay).connect(damp).connect(feedback).connect(delay);
  damp.connect(master);
  const g: MixGraph = { ctx, master, masterVol, limiter, preMeter, reverbIn, convolver, delayIn, delay, feedback, channels: new Map(), meters, irKey: `${decay}` };
  if (p) setBusParams(g, p, false);
  return g;
}

function setBusParams(g: MixGraph, p: Project, smooth: boolean) {
  const m = p.master ?? { volume: 0.8, reverbDecay: 2.2, delayBeats: 0.75, delayFeedback: 0.35 };
  const now = g.ctx.currentTime;
  const set = (a: AudioParam, v: number) => (smooth ? a.setTargetAtTime(v, now, 0.02) : (a.value = v));
  set(g.masterVol.gain, m.volume);
  set(g.delay.delayTime, Math.min(4, (m.delayBeats * 60) / p.bpm));
  set(g.feedback.gain, Math.min(0.9, m.delayFeedback));
  if (g.irKey !== `${m.reverbDecay}`) { g.convolver.buffer = impulse(g.ctx, m.reverbDecay); g.irKey = `${m.reverbDecay}`; }
}

export function buildChannel(g: MixGraph, dest: AudioNode = g.master, sends = true): Channel {
  const ctx = g.ctx;
  const input = ctx.createGain();
  const eqLow = ctx.createBiquadFilter(); eqLow.type = 'lowshelf'; eqLow.frequency.value = 180;
  const eqMid = ctx.createBiquadFilter(); eqMid.type = 'peaking'; eqMid.Q.value = 0.9;
  const eqHigh = ctx.createBiquadFilter(); eqHigh.type = 'highshelf'; eqHigh.frequency.value = 5500;
  const comp = ctx.createDynamicsCompressor();
  const compWet = ctx.createGain(); const compDry = ctx.createGain();
  const makeup = ctx.createGain();
  const vol = ctx.createGain();
  const pan = ctx.createStereoPanner();
  const gate = ctx.createGain();
  const sendRev = ctx.createGain(); sendRev.gain.value = 0;
  const sendDel = ctx.createGain(); sendDel.gain.value = 0;
  input.connect(eqLow).connect(eqMid).connect(eqHigh);
  eqHigh.connect(comp).connect(compWet).connect(makeup);
  eqHigh.connect(compDry).connect(makeup);
  makeup.connect(vol).connect(pan).connect(gate).connect(dest);
  if (sends) { gate.connect(sendRev).connect(g.reverbIn); gate.connect(sendDel).connect(g.delayIn); }
  let meter: AnalyserNode | null = null;
  if (g.meters) { meter = ctx.createAnalyser(); meter.fftSize = 512; gate.connect(meter); }
  return { input, eqLow, eqMid, eqHigh, comp, compWet, compDry, makeup, vol, pan, gate, sendRev, sendDel, meter };
}

export function channelParam(ch: Channel, p: AutomationParam): AudioParam | null {
  switch (p) {
    case 'volume': return ch.vol.gain;
    case 'pan': return ch.pan.pan;
    case 'sendReverb': return ch.sendRev.gain;
    case 'sendDelay': return ch.sendDel.gain;
    case 'eqLow': return ch.eqLow.gain;
    case 'eqHigh': return ch.eqHigh.gain;
    default: return null;
  }
}

/** Static values for one track's channel. Automated params are skipped while `skipAutomated` is true. */
function applyTrack(g: MixGraph, ch: Channel, t: Track, audible: boolean, smooth: boolean, automationBeat: number | null) {
  const now = g.ctx.currentTime;
  const fx = t.fx ?? defaultFx();
  const automated = new Map(activeLanes(t).map((l) => [l.param, l]));
  const set = (param: AudioParam, v: number, key?: AutomationParam) => {
    if (key && automated.has(key)) {
      if (automationBeat == null) return; // the scheduler owns this param while playing
      v = valueAt(automated.get(key)!, automationBeat);
    }
    if (smooth) param.setTargetAtTime(v, now, 0.015); else param.value = v;
  };
  set(ch.vol.gain, t.volume, 'volume');
  set(ch.pan.pan, t.pan, 'pan');
  set(ch.gate.gain, audible ? 1 : 0);
  set(ch.sendRev.gain, fx.sendReverb, 'sendReverb');
  set(ch.sendDel.gain, fx.sendDelay, 'sendDelay');
  set(ch.eqLow.gain, fx.eq.low, 'eqLow');
  set(ch.eqMid.gain, fx.eq.mid);
  ch.eqMid.frequency.value = fx.eq.midFreq;
  set(ch.eqHigh.gain, fx.eq.high, 'eqHigh');
  const c = fx.comp;
  set(ch.compWet.gain, c.on ? 1 : 0);
  set(ch.compDry.gain, c.on ? 0 : 1);
  ch.comp.threshold.value = c.threshold; ch.comp.ratio.value = c.ratio; ch.comp.attack.value = c.attack; ch.comp.release.value = c.release; ch.comp.knee.value = 6;
  set(ch.makeup.gain, c.on ? Math.pow(10, c.makeup / 20) : 1);
}

/**
 * Apply project mixer settings. `automationBeat` = transport position when stopped (automated params snap to their
 * value there) or null while playing (the scheduler drives them).
 */
export function applyMixer(g: MixGraph, p: Project, smooth = true, automationBeat: number | null = 0) {
  setBusParams(g, p, smooth);
  const audible = audibleTrackIds(p);
  for (const t of p.tracks) {
    let ch = g.channels.get(t.id);
    if (!ch) { ch = buildChannel(g); g.channels.set(t.id, ch); }
    applyTrack(g, ch, t, audible.has(t.id), smooth, automationBeat);
  }
  for (const [id, ch] of g.channels) {
    if (!p.tracks.some((t) => t.id === id)) { ch.gate.disconnect(); g.channels.delete(id); }
  }
}

/**
 * Write automation from `fromBeat` up to `endBeat` into the AudioParams (`timeOf` maps beats to context time).
 * Everything already scheduled after fromBeat is replaced, so this is called on play, after a seek, at each loop
 * jump and whenever lanes or tempo change while playing. With a finite endBeat (loop end) the ramp stops at the
 * value the lane has there; the loop jump then resets to the loop start value.
 */
export function scheduleAutomation(g: MixGraph, p: Project, fromBeat: number, endBeat: number, timeOf: (b: number) => number, t0?: number) {
  for (const t of p.tracks) {
    const ch = g.channels.get(t.id);
    if (!ch) continue;
    for (const lane of activeLanes(t)) {
      const param = channelParam(ch, lane.param);
      if (!param) continue;
      const start = Math.max(0, t0 ?? timeOf(fromBeat));
      param.cancelScheduledValues(start);
      param.setValueAtTime(valueAt(lane, fromBeat), start);
      for (const pt of lane.points) {
        if (pt.beat > fromBeat && pt.beat < endBeat) param.linearRampToValueAtTime(pt.value, timeOf(pt.beat));
      }
      if (Number.isFinite(endBeat)) param.linearRampToValueAtTime(valueAt(lane, endBeat), timeOf(endBeat));
    }
  }
}

/** Cancel every automation ramp (stop / lanes removed); static values are then re-applied by applyMixer. */
export function cancelAutomation(g: MixGraph, from = 0) {
  for (const ch of g.channels.values()) {
    for (const k of ['volume', 'pan', 'sendReverb', 'sendDelay', 'eqLow', 'eqHigh'] as AutomationParam[]) channelParam(ch, k)?.cancelScheduledValues(from);
  }
}

/** Live meter reading: peak of a channel or the master (pre-limiter). */
export function peak(an: AnalyserNode | null, buf?: Float32Array): number {
  if (!an) return 0;
  const b = buf && buf.length === an.fftSize ? buf : new Float32Array(an.fftSize);
  an.getFloatTimeDomainData(b as Float32Array<ArrayBuffer>);
  let m = 0;
  for (let i = 0; i < b.length; i++) { const v = Math.abs(b[i]); if (v > m) m = v; }
  return m;
}
