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
  macro: MacroNodes;
}
/** The Effects tab's chain, in front of the EQ: drive → crush → filter → chorus → width. At 0 each one is bypassed. */
export interface MacroNodes {
  driveIn: GainNode; driveShaper: WaveShaperNode; driveWet: GainNode; driveDry: GainNode; driveOut: GainNode;
  crushShaper: WaveShaperNode; crushWet: GainNode; crushDry: GainNode; crushOut: GainNode; crushBits: number;
  filter: BiquadFilterNode; filterWet: GainNode; filterDry: GainNode;
  chorusWet: GainNode; chorusDepth: GainNode; chorusOut: GainNode;
  sideGain: GainNode; haas: GainNode; out: GainNode;
}
const tanhCurve = (() => { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * 3) / Math.tanh(3); } return c; })();
function stairCurve(bits: number) {
  const n = 4096, c = new Float32Array(n), steps = Math.pow(2, bits) / 2;
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.round(x * steps) / steps; }
  return c;
}
function buildMacro(ctx: BaseAudioContext, input: AudioNode, dest: AudioNode): MacroNodes {
  // drive: a soft-clip with the gain pushed in front of it, blended in as the knob turns
  const driveIn = ctx.createGain(), driveShaper = ctx.createWaveShaper(), driveWet = ctx.createGain(), driveDry = ctx.createGain(), driveOut = ctx.createGain();
  driveShaper.curve = tanhCurve; driveShaper.oversample = '2x'; driveWet.gain.value = 0;
  input.connect(driveIn).connect(driveShaper).connect(driveWet).connect(driveOut);
  input.connect(driveDry).connect(driveOut);
  // crush: fewer bits (a staircase), blended in
  const crushShaper = ctx.createWaveShaper(), crushWet = ctx.createGain(), crushDry = ctx.createGain(), crushOut = ctx.createGain();
  crushShaper.curve = stairCurve(16); crushWet.gain.value = 0;
  driveOut.connect(crushShaper).connect(crushWet).connect(crushOut);
  driveOut.connect(crushDry).connect(crushOut);
  // filter: a resonant low-pass, wide open at 0
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 20000; filter.Q.value = 0.7;
  const filterWet = ctx.createGain(), filterDry = ctx.createGain(), filterOut = ctx.createGain(); filterWet.gain.value = 0;
  crushOut.connect(filter).connect(filterWet).connect(filterOut);
  crushOut.connect(filterDry).connect(filterOut); // knob at 0: straight through, untouched
  // chorus: two slowly swaying short delays, one per side
  const chorusOut = ctx.createGain(), chorusWet = ctx.createGain(); chorusWet.gain.value = 0;
  filterOut.connect(chorusOut);
  const merge = ctx.createChannelMerger(2);
  const chorusDepth = ctx.createGain(); chorusDepth.gain.value = 0.004;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.7; lfo.connect(chorusDepth);
  [0.014, 0.021].forEach((base, side) => {
    const d = ctx.createDelay(0.05); d.delayTime.value = base;
    const inv = ctx.createGain(); inv.gain.value = side ? -1 : 1; // the sides sway in opposite directions
    chorusDepth.connect(inv).connect(d.delayTime);
    filterOut.connect(d).connect(merge, 0, side);
  });
  merge.connect(chorusWet).connect(chorusOut);
  lfo.start();
  // width: mid/side — more side, plus a short delayed copy of the middle into the side so mono sounds get wide too
  const split = ctx.createChannelSplitter(2), toSt = ctx.createGain(); toSt.channelCount = 2; toSt.channelCountMode = 'explicit';
  chorusOut.connect(toSt).connect(split);
  const mid = ctx.createGain(), side = ctx.createGain(); mid.gain.value = 0.5; side.gain.value = 0.5;
  const negR = ctx.createGain(); negR.gain.value = -1;
  split.connect(mid, 0); split.connect(mid, 1); split.connect(side, 0); split.connect(negR, 1).connect(side);
  const sideGain = ctx.createGain(); sideGain.gain.value = 1;
  const haasDelay = ctx.createDelay(0.05); haasDelay.delayTime.value = 0.011;
  const haas = ctx.createGain(); haas.gain.value = 0;
  side.connect(sideGain); mid.connect(haasDelay).connect(haas).connect(sideGain);
  const outL = ctx.createGain(), outR = ctx.createGain(), sideNeg = ctx.createGain(); sideNeg.gain.value = -1;
  mid.connect(outL); sideGain.connect(outL);
  mid.connect(outR); sideGain.connect(sideNeg).connect(outR);
  const outMerge = ctx.createChannelMerger(2);
  outL.connect(outMerge, 0, 0); outR.connect(outMerge, 0, 1);
  const out = ctx.createGain();
  outMerge.connect(out).connect(dest);
  return { driveIn, driveShaper, driveWet, driveDry, driveOut, crushShaper, crushWet, crushDry, crushOut, crushBits: 16, filter, filterWet, filterDry, chorusWet, chorusDepth, chorusOut, sideGain, haas, out };
}
/** Knob values (0..1) → the chain. Smoothed so turning a knob while it plays doesn't click. */
function applyMacro(m: MacroNodes, mf: { drive: number; crush: number; filter: number; reso: number; chorus: number; width: number } | undefined, now: number, smooth: boolean) {
  const v = mf ?? { drive: 0, crush: 0, filter: 0, reso: 0, chorus: 0, width: 0 };
  const set = (a: AudioParam, x: number) => (smooth ? a.setTargetAtTime(x, now, 0.02) : (a.value = x));
  set(m.driveIn.gain, 1 + v.drive * 14);
  set(m.driveWet.gain, v.drive > 0 ? Math.min(1, v.drive * 2.5) / Math.pow(1 + v.drive * 14, 0.65) : 0); // pushed in hard, brought back down so it doesn't just get louder
  set(m.driveDry.gain, v.drive > 0 ? 1 - Math.min(1, v.drive * 2.5) : 1);
  const bits = Math.round(16 - v.crush * 13); // 16 → 3 bits
  if (bits !== m.crushBits) { m.crushShaper.curve = stairCurve(bits); m.crushBits = bits; }
  set(m.crushWet.gain, v.crush > 0 ? Math.min(1, v.crush * 3) : 0);
  set(m.crushDry.gain, v.crush > 0 ? 1 - Math.min(1, v.crush * 3) : 1);
  set(m.filter.frequency, 20000 * Math.pow(0.0075, v.filter)); // 20 kHz open → 150 Hz
  set(m.filter.Q, 0.7 + v.reso * 14);
  const filtOn = v.filter > 0 || v.reso > 0;
  set(m.filterWet.gain, filtOn ? 1 : 0); set(m.filterDry.gain, filtOn ? 0 : 1);
  set(m.chorusWet.gain, v.chorus * 0.8);
  set(m.chorusDepth.gain, 0.002 + v.chorus * 0.004);
  set(m.sideGain.gain, 1 + v.width * 1.5);
  set(m.haas.gain, v.width * 0.2); // (it goes through sideGain too: about half the middle's level at full width)
}

export interface MixGraph {
  ctx: BaseAudioContext;
  /** master bus input (instruments of the metronome / reference also connect here) */
  master: GainNode;
  masterVol: GainNode;
  limiter: DynamicsCompressorNode;
  /** the last node (after the limiter's ceiling): what connects to the destination */
  out: AudioNode;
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
  const g: MixGraph = { ctx, master, masterVol, limiter, out: ceiling, preMeter, reverbIn, convolver, delayIn, delay, feedback, channels: new Map(), meters, irKey: `${decay}` };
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
  const macroIn = ctx.createGain();
  const macro = buildMacro(ctx, input, macroIn);
  macroIn.connect(eqLow).connect(eqMid).connect(eqHigh);
  eqHigh.connect(comp).connect(compWet).connect(makeup);
  eqHigh.connect(compDry).connect(makeup);
  makeup.connect(vol).connect(pan).connect(gate).connect(dest);
  if (sends) { gate.connect(sendRev).connect(g.reverbIn); gate.connect(sendDel).connect(g.delayIn); }
  let meter: AnalyserNode | null = null;
  if (g.meters) { meter = ctx.createAnalyser(); meter.fftSize = 512; gate.connect(meter); }
  return { input, eqLow, eqMid, eqHigh, comp, compWet, compDry, makeup, vol, pan, gate, sendRev, sendDel, meter, macro };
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
  applyMacro(ch.macro, fx.macro, now, smooth);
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
