import type { PadFx, PadFxType } from './types';

/**
 * Sound effects, per drum (Drums page › FX) and per track (Instrument › FX, on every note or audio clip): all 20
 * listed in tabs by kind, each off until switched on; the ones on run in the fixed order of FX_TYPES (a signal chain:
 * reverse → shape → dynamics → distort → character → tuned → pitch → movement → time). The 13 marked `drum` were made
 * for one-shots (inspired by what a performance sampler offers); the rest for notes and held sounds. Names and
 * settings are our own.
 * Effects that add a pitch (Resonator, Ring, Pitch Drop) always land on a note of the A4 = 432 Hz grid.
 */

export type ParamKind = 'pct' | 'hz' | 'cutoff' | 'db' | 'ms' | 's' | 'note' | 'choice' | 'bits' | 'khz' | 'rate' | 'bipolar' | 'cents' | 'oct';
export interface ParamDef { key: string; label: string; min: number; max: number; step: number; kind: ParamKind; options?: string[] }
export interface FxPreset { name: string; params: Record<string, number> }
export type FxCategory = 'shape' | 'grit' | 'pitch' | 'movement' | 'space';
export interface FxDef {
  label: string; desc: string; params: ParamDef[]; presets: FxPreset[]; /** params a preset never changes (the note) */ keep?: string[];
  cat: FxCategory;
  /** from the drum FX set (made for hits; works on anything) — the rest were made for notes and held sounds */
  drum?: boolean;
}
export const FX_CATEGORIES: { key: FxCategory; label: string }[] = [
  // shown in this order (Reverb & Echo first, so it's easy to find); the sound always runs in FX_TYPES order, reverb and echo last
  { key: 'space', label: 'Reverb & Echo' }, { key: 'shape', label: 'Shape' }, { key: 'grit', label: 'Grit' }, { key: 'pitch', label: 'Pitch' }, { key: 'movement', label: 'Movement' },
];

export const ECHO_TIMES = ['1/16', '1/8 triplet', '1/8', 'dotted 1/8', '1/4'];
export const ECHO_BEATS = [0.25, 1 / 3, 0.5, 0.75, 1];
export const CHOP_RATES = ['1/32', '1/16 triplet', '1/16', '1/8'];
export const CHOP_BEATS = [0.125, 1 / 6, 0.25, 0.5];
export const DROP_AMOUNTS = ['Full stop', 'Octave', 'Fifth', 'Fourth', 'Whole tone'];
export const DROP_SEMIS = [Infinity, 12, 7, 5, 2];
export const SYNC_RATES = ['1 bar', '1/2', '1/4', '1/8', '1/8 triplet', '1/16'];
export const SYNC_BEATS = [4, 2, 1, 0.5, 1 / 3, 0.25];
export const HARMONY_NAMES = ['Minor 3rd', 'Major 3rd', '4th', '5th', 'Minor 6th', 'Major 6th', 'Octave', '3rd below', '4th below', '5th below', 'Octave below'];
export const HARMONY_SEMIS = [3, 4, 5, 7, 8, 9, 12, -4, -5, -7, -12];
export const OCTAVE_MODES = ['Below', 'Above', 'Both', 'Two below'];

const pct = (key: string, label: string): ParamDef => ({ key, label, min: 0, max: 1, step: 0.01, kind: 'pct' });
const choice = (key: string, label: string, options: string[]): ParamDef => ({ key, label, min: 0, max: options.length - 1, step: 1, kind: 'choice', options });
const note = (): ParamDef => ({ key: 'note', label: 'Note', min: 24, max: 96, step: 1, kind: 'note' });

export const FX_TYPES: PadFxType[] = ['reverse', 'swell', 'tone', 'punch', 'compress', 'drive', 'crush', 'vinyl', 'resonator', 'ring', 'octave', 'harmony', 'drop',
  'vibrato', 'tremolo', 'autofilter', 'motion', 'chop', 'echo', 'space'];
/** The effects that are on, in chain order. */
export const activeFx = (list: PadFx[] | undefined): PadFx[] =>
  (list ?? []).filter((f) => f.on !== false).sort((a, b) => FX_TYPES.indexOf(a.type) - FX_TYPES.indexOf(b.type));

export const FX_DEFS: Record<PadFxType, FxDef> = {
  tone: {
    label: 'Tone', cat: 'shape', drum: true, desc: 'filter with resonance and drive: dull it, thin it, make it honk',
    params: [choice('mode', 'Type', ['Low-pass', 'High-pass', 'Band-pass']), { key: 'cutoff', label: 'Cutoff', min: 0, max: 1, step: 0.005, kind: 'cutoff' }, pct('reso', 'Resonance'), pct('drive', 'Drive')],
    presets: [
      { name: 'Dull', params: { mode: 0, cutoff: 0.66, reso: 0.1, drive: 0 } },
      { name: 'Thin', params: { mode: 1, cutoff: 0.46, reso: 0.15, drive: 0 } },
      { name: 'Telephone', params: { mode: 2, cutoff: 0.56, reso: 0.45, drive: 0.35 } },
      { name: 'Squelch', params: { mode: 0, cutoff: 0.5, reso: 0.85, drive: 0.5 } },
    ],
  },
  crush: {
    label: 'Crush', cat: 'grit', drum: true, desc: 'fewer bits and a lower sample rate: classic sampler grit',
    params: [{ key: 'bits', label: 'Bits', min: 2, max: 16, step: 1, kind: 'bits' }, { key: 'rate', label: 'Rate', min: 2, max: 44, step: 1, kind: 'khz' }, pct('mix', 'Mix')],
    presets: [
      { name: '12-bit Classic', params: { bits: 12, rate: 26, mix: 1 } },
      { name: 'Dusty', params: { bits: 10, rate: 16, mix: 1 } },
      { name: 'Crunchy', params: { bits: 8, rate: 11, mix: 1 } },
      { name: 'Broken', params: { bits: 4, rate: 6, mix: 0.8 } },
    ],
  },
  drive: {
    label: 'Drive', cat: 'grit', drum: true, desc: 'saturation, from warm tape to fuzz',
    params: [choice('type', 'Type', ['Warm', 'Hard', 'Fuzz']), pct('amount', 'Amount'), pct('tone', 'Tone')],
    presets: [
      { name: 'Warm Tape', params: { type: 0, amount: 0.4, tone: 0.7 } },
      { name: 'Hot', params: { type: 1, amount: 0.6, tone: 0.8 } },
      { name: 'Fuzz', params: { type: 2, amount: 0.8, tone: 0.6 } },
      { name: 'Destroy', params: { type: 1, amount: 1, tone: 0.5 } },
    ],
  },
  vinyl: {
    label: 'Vinyl / Tape', cat: 'grit', drum: true, desc: 'crackle, hiss, an old narrow sound and a little wobble',
    params: [pct('crackle', 'Crackle'), pct('hiss', 'Hiss'), pct('age', 'Age'), pct('wobble', 'Wobble')],
    presets: [
      { name: 'Clean Vinyl', params: { crackle: 0.35, hiss: 0.05, age: 0.25, wobble: 0.05 } },
      { name: 'Dusty Record', params: { crackle: 0.7, hiss: 0.15, age: 0.55, wobble: 0.15 } },
      { name: 'Old Cassette', params: { crackle: 0, hiss: 0.5, age: 0.5, wobble: 0.4 } },
      { name: 'Worn Out', params: { crackle: 0.6, hiss: 0.4, age: 0.85, wobble: 0.6 } },
    ],
  },
  resonator: {
    label: 'Resonator', cat: 'pitch', drum: true, desc: 'the hit rings at a note of the 432 grid',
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
    label: 'Ring', cat: 'pitch', drum: true, desc: 'ring modulation at a 432 note: metallic, bell-like, robotic',
    params: [note(), pct('mix', 'Mix')],
    keep: ['note'],
    presets: [
      { name: 'Subtle', params: { mix: 0.3 } },
      { name: 'Bell', params: { mix: 0.6 } },
      { name: 'Robot', params: { mix: 1 } },
    ],
  },
  space: {
    label: 'Reverb', cat: 'space', drum: true, desc: 'a room, plate or hall reverb around this sound only',
    params: [pct('size', 'Size'), pct('damp', 'Damping'), { key: 'predelay', label: 'Pre-delay', min: 0, max: 100, step: 1, kind: 'ms' }, pct('mix', 'Mix')],
    presets: [
      { name: 'Small Room', params: { size: 0.15, damp: 0.6, predelay: 5, mix: 0.25 } },
      { name: 'Plate', params: { size: 0.4, damp: 0.25, predelay: 15, mix: 0.3 } },
      { name: 'Hall', params: { size: 0.7, damp: 0.45, predelay: 25, mix: 0.35 } },
      { name: 'Huge', params: { size: 1, damp: 0.35, predelay: 40, mix: 0.5 } },
    ],
  },
  echo: {
    label: 'Echo', cat: 'space', drum: true, desc: 'repeats in time with the song, darker each time like tape',
    params: [choice('time', 'Time', ECHO_TIMES), pct('feedback', 'Feedback'), pct('tone', 'Tone'), pct('mix', 'Mix')],
    presets: [
      { name: 'Slap', params: { time: 0, feedback: 0.15, tone: 0.8, mix: 0.35 } },
      { name: 'Tape', params: { time: 2, feedback: 0.45, tone: 0.55, mix: 0.4 } },
      { name: 'Dub', params: { time: 3, feedback: 0.65, tone: 0.35, mix: 0.45 } },
      { name: 'Quarter', params: { time: 4, feedback: 0.35, tone: 0.6, mix: 0.35 } },
    ],
  },
  motion: {
    label: 'Motion', cat: 'movement', drum: true, desc: 'chorus, flanger or phaser: swirl and sweep',
    params: [choice('type', 'Type', ['Chorus', 'Flanger', 'Phaser']), { key: 'rate', label: 'Rate', min: 0.05, max: 8, step: 0.05, kind: 'hz' }, pct('depth', 'Depth'), pct('mix', 'Mix')],
    presets: [
      { name: 'Chorus', params: { type: 0, rate: 0.8, depth: 0.5, mix: 0.5 } },
      { name: 'Jet', params: { type: 1, rate: 0.3, depth: 0.8, mix: 0.6 } },
      { name: 'Slow Phase', params: { type: 2, rate: 0.25, depth: 0.7, mix: 0.6 } },
      { name: 'Wobble', params: { type: 0, rate: 5, depth: 0.6, mix: 0.6 } },
    ],
  },
  punch: {
    label: 'Punch', cat: 'shape', drum: true, desc: 'attack and sustain shaping with a 3-band EQ',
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
    label: 'Pitch Drop', cat: 'pitch', drum: true, desc: 'the tail slides down like a stopping tape, landing on a 432 note',
    params: [choice('amount', 'Drop to', DROP_AMOUNTS), { key: 'start', label: 'Start', min: 0, max: 1, step: 0.01, kind: 's' }, { key: 'length', label: 'Length', min: 0.05, max: 2, step: 0.01, kind: 's' }],
    presets: [
      { name: 'Tape Stop', params: { amount: 0, start: 0.08, length: 0.5 } },
      { name: 'Record Brake', params: { amount: 0, start: 0, length: 0.25 } },
      { name: 'Octave Dive', params: { amount: 1, start: 0, length: 0.3 } },
      { name: 'Slow Sag', params: { amount: 3, start: 0.05, length: 0.8 } },
    ],
  },
  chop: {
    label: 'Chop / Pan', cat: 'movement', drum: true, desc: 'gate or pan in time with the song',
    params: [choice('mode', 'Mode', ['Gate', 'Pan', 'Gate + Pan']), choice('rate', 'Rate', CHOP_RATES), pct('depth', 'Depth')],
    presets: [
      { name: 'Stutter', params: { mode: 0, rate: 0, depth: 1 } },
      { name: 'Gate', params: { mode: 0, rate: 2, depth: 0.9 } },
      { name: 'Auto-Pan', params: { mode: 1, rate: 3, depth: 0.8 } },
      { name: 'Ping-Pong', params: { mode: 2, rate: 2, depth: 0.7 } },
    ],
  },
  reverse: {
    label: 'Reverse', cat: 'shape', drum: true, desc: 'plays the hit or note backwards (a clip: the whole clip), swelling up into its attack',
    params: [{ key: 'length', label: 'Length', min: 0.05, max: 3, step: 0.01, kind: 's' }, pct('fade', 'Fade in')],
    presets: [
      { name: 'Swell', params: { length: 1, fade: 0.6 } },
      { name: 'Suck', params: { length: 0.35, fade: 0.3 } },
      { name: 'Full', params: { length: 3, fade: 0.15 } },
      { name: 'Backwards Hit', params: { length: 0.15, fade: 0 } },
    ],
  },
  swell: {
    label: 'Swell', cat: 'shape', desc: 'each note fades in, like a bowed string or a reversed sound',
    params: [{ key: 'time', label: 'Time', min: 0.02, max: 4, step: 0.01, kind: 's' }, choice('curve', 'Curve', ['Even', 'Slow start', 'Fast start']), pct('from', 'Start level')],
    presets: [
      { name: 'Soft Bow', params: { time: 0.35, curve: 0, from: 0 } },
      { name: 'Slow Swell', params: { time: 1.5, curve: 1, from: 0 } },
      { name: 'Backwards Feel', params: { time: 0.8, curve: 1, from: 0 } },
      { name: 'Ease In', params: { time: 0.15, curve: 2, from: 0.3 } },
    ],
  },
  compress: {
    label: 'Compress', cat: 'shape', desc: 'evens out the level: quiet parts come up, peaks are held down',
    params: [{ key: 'threshold', label: 'Threshold', min: -60, max: 0, step: 0.5, kind: 'db' }, { key: 'ratio', label: 'Ratio', min: 1, max: 20, step: 0.5, kind: 'bits' },
      { key: 'attack', label: 'Attack', min: 0, max: 200, step: 1, kind: 'ms' }, { key: 'release', label: 'Release', min: 10, max: 1000, step: 5, kind: 'ms' }, { key: 'makeup', label: 'Makeup', min: 0, max: 24, step: 0.5, kind: 'db' }],
    presets: [
      { name: 'Gentle', params: { threshold: -18, ratio: 2, attack: 20, release: 200, makeup: 3 } },
      { name: 'Even', params: { threshold: -24, ratio: 4, attack: 10, release: 150, makeup: 6 } },
      { name: 'Squash', params: { threshold: -36, ratio: 12, attack: 2, release: 100, makeup: 12 } },
      { name: 'Keep the Attack', params: { threshold: -24, ratio: 4, attack: 40, release: 250, makeup: 5 } },
    ],
  },
  octave: {
    label: 'Octave', cat: 'pitch', desc: 'adds the same note an octave below and/or above (exactly, so it stays on the 432 grid)',
    params: [choice('mode', 'Adds', OCTAVE_MODES), pct('level', 'Level'), pct('dry', 'Original')],
    presets: [
      { name: 'Sub', params: { mode: 0, level: 0.7, dry: 1 } },
      { name: 'Sparkle', params: { mode: 1, level: 0.45, dry: 1 } },
      { name: 'Organ', params: { mode: 2, level: 0.55, dry: 1 } },
      { name: 'Deep', params: { mode: 3, level: 0.6, dry: 1 } },
    ],
  },
  harmony: {
    label: 'Harmony', cat: 'pitch', desc: 'adds one or two parallel notes at fixed intervals, on the 432 grid',
    params: [choice('voice1', 'Voice 1', HARMONY_NAMES), choice('voice2', 'Voice 2', ['None', ...HARMONY_NAMES]), pct('level', 'Level'), pct('dry', 'Original')],
    presets: [
      { name: 'Fifths', params: { voice1: 3, voice2: 0, level: 0.6, dry: 1 } },
      { name: 'Major', params: { voice1: 1, voice2: 4, level: 0.5, dry: 1 } },
      { name: 'Minor', params: { voice1: 0, voice2: 4, level: 0.5, dry: 1 } },
      { name: 'Power', params: { voice1: 3, voice2: 7, level: 0.55, dry: 1 } },
      { name: 'Sus', params: { voice1: 2, voice2: 4, level: 0.5, dry: 1 } },
    ],
  },
  vibrato: {
    label: 'Vibrato', cat: 'movement', desc: 'the pitch wavers around the note, like a singer or a string player',
    params: [{ key: 'rate', label: 'Rate', min: 0.5, max: 12, step: 0.1, kind: 'hz' }, { key: 'depth', label: 'Depth', min: 0, max: 100, step: 1, kind: 'cents' }, { key: 'delay', label: 'Comes in', min: 0, max: 2, step: 0.01, kind: 's' }],
    presets: [
      { name: 'Gentle', params: { rate: 5, depth: 12, delay: 0.25 } },
      { name: 'Singer', params: { rate: 5.5, depth: 30, delay: 0.35 } },
      { name: 'Wide', params: { rate: 4, depth: 60, delay: 0 } },
      { name: 'Warble', params: { rate: 9, depth: 22, delay: 0 } },
    ],
  },
  tremolo: {
    label: 'Tremolo', cat: 'movement', desc: 'the volume pulses in time with the song',
    params: [choice('rate', 'Rate', SYNC_RATES), choice('shape', 'Shape', ['Smooth', 'Triangle', 'Hard']), pct('depth', 'Depth')],
    presets: [
      { name: 'Soft Pulse', params: { rate: 3, shape: 0, depth: 0.45 } },
      { name: 'Choppy', params: { rate: 5, shape: 2, depth: 0.85 } },
      { name: 'Slow Wave', params: { rate: 2, shape: 0, depth: 0.7 } },
      { name: 'Triplet', params: { rate: 4, shape: 1, depth: 0.6 } },
    ],
  },
  autofilter: {
    label: 'Auto-Filter', cat: 'movement', desc: 'a filter that sweeps by itself: wah, opening up, closing down',
    params: [choice('mode', 'Moves', ['Back and forth', 'Opens up', 'Closes down']), choice('rate', 'Speed', SYNC_RATES), { key: 'cutoff', label: 'Cutoff', min: 0, max: 1, step: 0.005, kind: 'cutoff' },
      { key: 'range', label: 'Range', min: 0, max: 6, step: 0.1, kind: 'oct' }, pct('reso', 'Resonance')],
    presets: [
      { name: 'Wah Wah', params: { mode: 0, rate: 3, cutoff: 0.5, range: 2.5, reso: 0.7 } },
      { name: 'Slow Sweep', params: { mode: 0, rate: 0, cutoff: 0.45, range: 3, reso: 0.4 } },
      { name: 'Open Up', params: { mode: 1, rate: 1, cutoff: 0.35, range: 4, reso: 0.5 } },
      { name: 'Close Down', params: { mode: 2, rate: 2, cutoff: 0.4, range: 4, reso: 0.45 } },
      { name: 'Funk', params: { mode: 1, rate: 5, cutoff: 0.4, range: 3, reso: 0.8 } },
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
    case 'octave': case 'harmony': case 'vibrato': return 0.08;
    case 'compress': return param(fx, 'release') / 1000;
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
    case 'cents': return `±${Math.round(v)} ¢`;
    case 'oct': return `${v.toFixed(1)} oct`;
    case 'note': return `${NAMES[Math.round(v) % 12]}${Math.floor(Math.round(v) / 12) - 1} · ${noteHz(Math.round(v)).toFixed(1)} Hz`;
    case 'choice': return d.options?.[Math.round(v)] ?? String(v);
    default: return String(v);
  }
}
