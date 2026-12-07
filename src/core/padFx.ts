import type { PadFx, PadFxType } from './types';

/**
 * Per-drum effects (“FX” on the Drums page): all 13 listed, each off until switched on; the ones on run in the fixed
 * order of FX_TYPES (a signal chain: reverse → shape → distort → character → tuned → pitch → movement → time).
 * Inspired by what a performance sampler offers for one-shots; names and settings are our own.
 * Effects that add a pitch (Resonator, Ring, Pitch Drop) always land on a note of the A4 = 432 Hz grid.
 */

export type ParamKind = 'pct' | 'hz' | 'cutoff' | 'db' | 'ms' | 's' | 'note' | 'choice' | 'bits' | 'khz' | 'rate' | 'bipolar';
export interface ParamDef { key: string; label: string; min: number; max: number; step: number; kind: ParamKind; options?: string[] }
export interface FxPreset { name: string; params: Record<string, number> }
export interface FxDef { label: string; desc: string; params: ParamDef[]; presets: FxPreset[]; /** params a preset never changes (the note) */ keep?: string[] }

export const ECHO_TIMES = ['1/16', '1/8 triplet', '1/8', 'dotted 1/8', '1/4'];
export const ECHO_BEATS = [0.25, 1 / 3, 0.5, 0.75, 1];
export const CHOP_RATES = ['1/32', '1/16 triplet', '1/16', '1/8'];
export const CHOP_BEATS = [0.125, 1 / 6, 0.25, 0.5];
export const DROP_AMOUNTS = ['Full stop', 'Octave', 'Fifth', 'Fourth', 'Whole tone'];
export const DROP_SEMIS = [Infinity, 12, 7, 5, 2];

const pct = (key: string, label: string): ParamDef => ({ key, label, min: 0, max: 1, step: 0.01, kind: 'pct' });
const choice = (key: string, label: string, options: string[]): ParamDef => ({ key, label, min: 0, max: options.length - 1, step: 1, kind: 'choice', options });
const note = (): ParamDef => ({ key: 'note', label: 'Note', min: 24, max: 96, step: 1, kind: 'note' });

export const FX_TYPES: PadFxType[] = ['reverse', 'tone', 'punch', 'drive', 'crush', 'vinyl', 'resonator', 'ring', 'drop', 'motion', 'chop', 'echo', 'space'];
/** The effects that are on, in chain order. */
export const activeFx = (list: PadFx[] | undefined): PadFx[] =>
  (list ?? []).filter((f) => f.on !== false).sort((a, b) => FX_TYPES.indexOf(a.type) - FX_TYPES.indexOf(b.type));

export const FX_DEFS: Record<PadFxType, FxDef> = {
  tone: {
    label: 'Tone', desc: 'filter with resonance and drive: dull it, thin it, make it honk',
    params: [choice('mode', 'Type', ['Low-pass', 'High-pass', 'Band-pass']), { key: 'cutoff', label: 'Cutoff', min: 0, max: 1, step: 0.005, kind: 'cutoff' }, pct('reso', 'Resonance'), pct('drive', 'Drive')],
    presets: [
      { name: 'Dull', params: { mode: 0, cutoff: 0.66, reso: 0.1, drive: 0 } },
      { name: 'Thin', params: { mode: 1, cutoff: 0.46, reso: 0.15, drive: 0 } },
      { name: 'Telephone', params: { mode: 2, cutoff: 0.56, reso: 0.45, drive: 0.35 } },
      { name: 'Squelch', params: { mode: 0, cutoff: 0.5, reso: 0.85, drive: 0.5 } },
    ],
  },
  crush: {
    label: 'Crush', desc: 'fewer bits and a lower sample rate: classic sampler grit',
    params: [{ key: 'bits', label: 'Bits', min: 2, max: 16, step: 1, kind: 'bits' }, { key: 'rate', label: 'Rate', min: 2, max: 44, step: 1, kind: 'khz' }, pct('mix', 'Mix')],
    presets: [
      { name: '12-bit Classic', params: { bits: 12, rate: 26, mix: 1 } },
      { name: 'Dusty', params: { bits: 10, rate: 16, mix: 1 } },
      { name: 'Crunchy', params: { bits: 8, rate: 11, mix: 1 } },
      { name: 'Broken', params: { bits: 4, rate: 6, mix: 0.8 } },
    ],
  },
  drive: {
    label: 'Drive', desc: 'saturation, from warm tape to fuzz',
    params: [choice('type', 'Type', ['Warm', 'Hard', 'Fuzz']), pct('amount', 'Amount'), pct('tone', 'Tone')],
    presets: [
      { name: 'Warm Tape', params: { type: 0, amount: 0.4, tone: 0.7 } },
      { name: 'Hot', params: { type: 1, amount: 0.6, tone: 0.8 } },
      { name: 'Fuzz', params: { type: 2, amount: 0.8, tone: 0.6 } },
      { name: 'Destroy', params: { type: 1, amount: 1, tone: 0.5 } },
    ],
  },
  vinyl: {
    label: 'Vinyl / Tape', desc: 'crackle, hiss, an old narrow sound and a little wobble',
    params: [pct('crackle', 'Crackle'), pct('hiss', 'Hiss'), pct('age', 'Age'), pct('wobble', 'Wobble')],
    presets: [
      { name: 'Clean Vinyl', params: { crackle: 0.35, hiss: 0.05, age: 0.25, wobble: 0.05 } },
      { name: 'Dusty Record', params: { crackle: 0.7, hiss: 0.15, age: 0.55, wobble: 0.15 } },
      { name: 'Old Cassette', params: { crackle: 0, hiss: 0.5, age: 0.5, wobble: 0.4 } },
      { name: 'Worn Out', params: { crackle: 0.6, hiss: 0.4, age: 0.85, wobble: 0.6 } },
    ],
  },
  resonator: {
    label: 'Resonator', desc: 'the hit rings at a note of the 432 grid',
    params: [note(), pct('decay', 'Ring'), { key: 'harmonics', label: 'Harmonics', min: 1, max: 6, step: 1, kind: 'bits' }, pct('mix', 'Mix')],
    keep: ['note'],
    presets: [
      { name: 'Hollow', params: { decay: 0.5, harmonics: 1, mix: 0.5 } },
      { name: 'Metal Ring', params: { decay: 0.7, harmonics: 4, mix: 0.5 } },
      { name: 'Bell', params: { decay: 0.85, harmonics: 3, mix: 0.6 } },
      { name: 'Drone', params: { decay: 0.97, harmonics: 2, mix: 0.45 } },
    ],
  },
  ring: {
    label: 'Ring', desc: 'ring modulation at a 432 note: metallic, bell-like, robotic',
    params: [note(), pct('mix', 'Mix')],
    keep: ['note'],
    presets: [
      { name: 'Subtle', params: { mix: 0.3 } },
      { name: 'Bell', params: { mix: 0.6 } },
      { name: 'Robot', params: { mix: 1 } },
    ],
  },
  space: {
    label: 'Space', desc: 'a room, plate or hall around this drum only',
    params: [pct('size', 'Size'), pct('damp', 'Damping'), { key: 'predelay', label: 'Pre-delay', min: 0, max: 100, step: 1, kind: 'ms' }, pct('mix', 'Mix')],
    presets: [
      { name: 'Small Room', params: { size: 0.15, damp: 0.6, predelay: 5, mix: 0.25 } },
      { name: 'Plate', params: { size: 0.4, damp: 0.25, predelay: 15, mix: 0.3 } },
      { name: 'Hall', params: { size: 0.7, damp: 0.45, predelay: 25, mix: 0.35 } },
      { name: 'Huge', params: { size: 1, damp: 0.35, predelay: 40, mix: 0.5 } },
    ],
  },
  echo: {
    label: 'Echo', desc: 'repeats in time with the song, darker each time like tape',
    params: [choice('time', 'Time', ECHO_TIMES), pct('feedback', 'Feedback'), pct('tone', 'Tone'), pct('mix', 'Mix')],
    presets: [
      { name: 'Slap', params: { time: 0, feedback: 0.15, tone: 0.8, mix: 0.35 } },
      { name: 'Tape', params: { time: 2, feedback: 0.45, tone: 0.55, mix: 0.4 } },
      { name: 'Dub', params: { time: 3, feedback: 0.65, tone: 0.35, mix: 0.45 } },
      { name: 'Quarter', params: { time: 4, feedback: 0.35, tone: 0.6, mix: 0.35 } },
    ],
  },
  motion: {
    label: 'Motion', desc: 'chorus, flanger or phaser: swirl and sweep',
    params: [choice('type', 'Type', ['Chorus', 'Flanger', 'Phaser']), { key: 'rate', label: 'Rate', min: 0.05, max: 8, step: 0.05, kind: 'hz' }, pct('depth', 'Depth'), pct('mix', 'Mix')],
    presets: [
      { name: 'Chorus', params: { type: 0, rate: 0.8, depth: 0.5, mix: 0.5 } },
      { name: 'Jet', params: { type: 1, rate: 0.3, depth: 0.8, mix: 0.6 } },
      { name: 'Slow Phase', params: { type: 2, rate: 0.25, depth: 0.7, mix: 0.6 } },
      { name: 'Wobble', params: { type: 0, rate: 5, depth: 0.6, mix: 0.6 } },
    ],
  },
  punch: {
    label: 'Punch', desc: 'attack and sustain shaping with a 3-band EQ',
    params: [{ key: 'attack', label: 'Attack', min: -1, max: 1, step: 0.01, kind: 'bipolar' }, { key: 'sustain', label: 'Sustain', min: -1, max: 1, step: 0.01, kind: 'bipolar' },
      { key: 'low', label: 'Low', min: -12, max: 12, step: 0.5, kind: 'db' }, { key: 'mid', label: 'Mid', min: -12, max: 12, step: 0.5, kind: 'db' }, { key: 'high', label: 'High', min: -12, max: 12, step: 0.5, kind: 'db' }],
    presets: [
      { name: 'Snap', params: { attack: 0.7, sustain: -0.3, low: 0, mid: 0, high: 3 } },
      { name: 'Fat', params: { attack: 0.2, sustain: 0.5, low: 5, mid: -2, high: 0 } },
      { name: 'Tight', params: { attack: 0.4, sustain: -0.8, low: 0, mid: 0, high: 0 } },
      { name: 'Boom', params: { attack: -0.2, sustain: 0.7, low: 7, mid: -3, high: -2 } },
    ],
  },
  drop: {
    label: 'Pitch Drop', desc: 'the tail slides down like a stopping tape, landing on a 432 note',
    params: [choice('amount', 'Drop to', DROP_AMOUNTS), { key: 'start', label: 'Start', min: 0, max: 1, step: 0.01, kind: 's' }, { key: 'length', label: 'Length', min: 0.05, max: 2, step: 0.01, kind: 's' }],
    presets: [
      { name: 'Tape Stop', params: { amount: 0, start: 0.08, length: 0.5 } },
      { name: 'Record Brake', params: { amount: 0, start: 0, length: 0.25 } },
      { name: 'Octave Dive', params: { amount: 1, start: 0, length: 0.3 } },
      { name: 'Slow Sag', params: { amount: 3, start: 0.05, length: 0.8 } },
    ],
  },
  chop: {
    label: 'Chop / Pan', desc: 'gate or pan in time with the song',
    params: [choice('mode', 'Mode', ['Gate', 'Pan', 'Gate + Pan']), choice('rate', 'Rate', CHOP_RATES), pct('depth', 'Depth')],
    presets: [
      { name: 'Stutter', params: { mode: 0, rate: 0, depth: 1 } },
      { name: 'Gate', params: { mode: 0, rate: 2, depth: 0.9 } },
      { name: 'Auto-Pan', params: { mode: 1, rate: 3, depth: 0.8 } },
      { name: 'Ping-Pong', params: { mode: 2, rate: 2, depth: 0.7 } },
    ],
  },
  reverse: {
    label: 'Reverse', desc: 'plays the hit backwards, swelling up into its attack',
    params: [{ key: 'length', label: 'Length', min: 0.05, max: 3, step: 0.01, kind: 's' }, pct('fade', 'Fade in')],
    presets: [
      { name: 'Swell', params: { length: 1, fade: 0.6 } },
      { name: 'Suck', params: { length: 0.35, fade: 0.3 } },
      { name: 'Full', params: { length: 3, fade: 0.15 } },
      { name: 'Backwards Hit', params: { length: 0.15, fade: 0 } },
    ],
  },
};

/** The intensity dial on every effect: 0 = bypassed, 1 = full (the default). */
export const intensity = (fx: PadFx) => Math.max(0, Math.min(1, fx.amount ?? 1));
/** The preset an effect's settings default to (older effects saved with no preset: the first one). */
export const basePreset = (fx: PadFx): FxPreset => FX_DEFS[fx.type].presets.find((p) => p.name === fx.preset) ?? FX_DEFS[fx.type].presets[0];
/** Default for one setting (its ↺ value): the preset's value; a note defaults to the drum's note. */
export function defaultParam(fx: PadFx, key: string, padNote: number): number {
  if (key === 'note') return Math.max(24, Math.min(96, Math.round(padNote)));
  const v = basePreset(fx).params[key];
  return v ?? FX_DEFS[fx.type].params.find((x) => x.key === key)!.min;
}
/** Every setting and the intensity back to the defaults. */
export function resetFx(fx: PadFx, padNote: number): PadFx {
  const params: Record<string, number> = {};
  for (const d of FX_DEFS[fx.type].params) params[d.key] = defaultParam(fx, d.key, padNote);
  const out: PadFx = { ...fx, preset: basePreset(fx).name, params };
  delete out.amount;
  return out;
}
export const isEdited = (fx: PadFx, padNote: number) =>
  intensity(fx) !== 1 || FX_DEFS[fx.type].params.some((d) => d.kind !== 'note' && Math.abs(param(fx, d.key) - defaultParam(fx, d.key, padNote)) > 1e-9);

/** Cache key of a reversed hit: everything that shapes the sound before the Reverse (sound, sample, effects above it). */
export function reverseKey(pad: { voice: string; rootNote: number; pitched: boolean; tuneCents: number; decay: number; shape?: unknown; assetId: string | null; start?: number; end?: number; matchTempo?: boolean; sourceTuning: string },
  prefix: PadFx[], bpm: number, sr: number, stretch: number): string {
  return JSON.stringify([pad.voice, pad.rootNote, pad.pitched, pad.tuneCents, pad.decay, pad.shape ?? null, pad.assetId, pad.start ?? null, pad.end ?? null, !!pad.matchTempo, pad.sourceTuning, prefix, bpm, sr, stretch]);
}
/** Reversed hits, rendered ahead of time (audio/render.ts prepareReverse); looked up by drumHit. */
export const REVERSED = new Map<string, AudioBuffer>();
/** The active effects split at the first Reverse: [before, the reverse, after]. */
export function splitAtReverse(list: PadFx[]): [PadFx[], PadFx | null, PadFx[]] {
  const k = list.findIndex((f) => f.type === 'reverse');
  return k < 0 ? [list, null, []] : [list.slice(0, k), list[k], list.slice(k + 1)];
}

/** A new effect slot with its first preset (the note, for tuned effects, from the pad's own note). */
export function newFx(type: PadFxType, padNote: number): PadFx {
  const d = FX_DEFS[type];
  const p = d.presets[0];
  const params: Record<string, number> = { ...p.params };
  if (d.params.some((x) => x.key === 'note')) params.note = Math.max(24, Math.min(96, Math.round(padNote)));
  return { type, preset: p.name, params, on: true };
}

/** The effect with a preset applied (tuned effects keep their note). */
export function withPreset(fx: PadFx, name: string): PadFx {
  const d = FX_DEFS[fx.type];
  const p = d.presets.find((x) => x.name === name);
  if (!p) return fx;
  const params: Record<string, number> = { ...p.params };
  for (const k of d.keep ?? []) if (fx.params[k] != null) params[k] = fx.params[k];
  return { ...fx, preset: name, params };
}

export const param = (fx: PadFx, key: string): number => {
  const v = fx.params[key];
  if (v != null && Number.isFinite(v)) return v;
  const d = FX_DEFS[fx.type].params.find((x) => x.key === key)!;
  return FX_DEFS[fx.type].presets[0].params[key] ?? d.min;
};

/** Filter cutoff knob (0..1) → Hz, 20 Hz … 20 kHz on a log scale. */
export const cutoffHz = (x: number) => 20 * Math.pow(1000, Math.max(0, Math.min(1, x)));
export const noteHz = (n: number) => 432 * Math.pow(2, (n - 69) / 12);

/** Seconds an effect keeps sounding after the dry hit ends (reverb, echo, ringing). */
export function fxTail(fx: PadFx, bpm: number): number {
  if (fx.on === false) return 0;
  switch (fx.type) {
    case 'space': return 0.3 + param(fx, 'size') * 3.7 + param(fx, 'predelay') / 1000;
    case 'echo': {
      const dt = (ECHO_BEATS[param(fx, 'time')] ?? 0.5) * 60 / bpm;
      const fb = Math.min(0.95, Math.max(0.01, param(fx, 'feedback')));
      return Math.min(12, dt * Math.ceil(Math.log(0.001) / Math.log(fb)) + dt);
    }
    case 'resonator': { const q = resonatorQ(param(fx, 'decay')); return Math.min(8, (7 * q) / (Math.PI * noteHz(param(fx, 'note')))); }
    case 'motion': return 0.05;
    default: return 0;
  }
}
export const resonatorQ = (decay: number) => 5 + Math.pow(Math.max(0, Math.min(1, decay)), 2) * 400;
export const padFxTail = (fx: PadFx[] | undefined, bpm: number) => activeFx(fx).reduce((t, f) => t + fxTail(f, bpm), 0);

/** Knob read-out. */
export function fmtParam(d: ParamDef, v: number): string {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  switch (d.kind) {
    case 'pct': return `${Math.round(v * 100)}%`;
    case 'bipolar': return `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
    case 'cutoff': { const h = cutoffHz(v); return h >= 1000 ? `${(h / 1000).toFixed(1)} kHz` : `${Math.round(h)} Hz`; }
    case 'hz': return `${v.toFixed(2)} Hz`;
    case 'db': return `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
    case 'ms': return `${Math.round(v)} ms`;
    case 's': return `${v.toFixed(2)} s`;
    case 'bits': return `${Math.round(v)}`;
    case 'khz': return `${Math.round(v)} kHz`;
    case 'note': return `${NAMES[Math.round(v) % 12]}${Math.floor(Math.round(v) / 12) - 1} · ${noteHz(Math.round(v)).toFixed(1)} Hz`;
    case 'choice': return d.options?.[Math.round(v)] ?? String(v);
    default: return String(v);
  }
}
