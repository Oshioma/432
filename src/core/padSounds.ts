import type { DrumPad, DrumVoice, KickShape } from './types';
import { canPitch } from './drumPitch';

/**
 * Pad sound libraries — kicks and snares (click to preview, double-click to keep). Every built-in sound is synthesized in the browser
 * (provenance: SOUNDS.md — no samples, nothing licensed) and sits on a note of the A4 = 432 Hz grid, so choosing
 * one keeps “All beats at 432”. Root notes: E1 28 · F1 29 · G1 31 · A1 33 · A#1 34 · C2 36 · D2 38.
 * Snare notes: D3 50 · E3 52 · F3 53 · F#3 54 · G3 55 · A3 57 · B3 59 · C4 60 · D4 62.
 * Sounds are grouped in categories of 9; the “Custom” category holds the user's own saved sounds (see store/customSounds).
 */
export interface PadSound {
  /** stored on the pad as `preset` — the built-in name, or `custom:<id>` for a user slot */
  key: string;
  name: string;
  desc: string;
  voice: DrumVoice;
  rootNote: number;
  decay: number;
  gain: number;
  shape?: KickShape;
  /** user kicks: the full pad snapshot (tuning, sample, settings) */
  pad?: Partial<DrumPad>;
}

type Def = Omit<PadSound, 'key'>;
const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const k = (name: string, desc: string, rootNote: number, decay: number, gain: number, shape?: KickShape): Def => ({ name, desc, voice: 'kick', rootNote, decay, gain, shape });
const a = (name: string, desc: string, rootNote: number, decay: number, gain = 0.8): Def => ({ name, desc, voice: 'akick', rootNote, decay, gain });
const sn = (name: string, desc: string, rootNote: number, decay: number, gain: number, shape?: KickShape): Def => ({ name, desc, voice: 'snare', rootNote, decay, gain, shape });
const e8 = (name: string, desc: string, rootNote: number, decay: number, gain = 0.8, shape?: KickShape): Def => ({ name, desc, voice: '808', rootNote, decay, gain, shape });

// an array, not an object: a key like '808' would be sorted first by JS
const KICK_DEFS: [string, Def[]][] = [
  ['Classic', [
    k('Classic', 'the original electronic kick', 31, 0.45, 0.8),
    k('Punchy', 'fast drop, more click, a little drive', 33, 0.32, 0.8, { startRatio: 4.5, sweep: 0.045, click: 0.5, drive: 0.3 }),
    k('Tight', 'short and dry, sits under busy beats', 36, 0.18, 0.85, { startRatio: 3, sweep: 0.03, click: 0.6, clickHz: 4000 }),
    k('Boom', 'slow drop, long round body', 29, 0.9, 0.8, { startRatio: 2.5, sweep: 0.12, click: 0.1 }),
    k('Soft', 'gentle, no click — for quiet songs', 31, 0.35, 0.85, { startRatio: 2, sweep: 0.09, click: 0, clickHz: 800 }),
    k('Thud', 'triangle body, dark and padded', 28, 0.6, 0.85, { wave: 'triangle', startRatio: 2, sweep: 0.1, click: 0.2, clickHz: 600 }),
    a('Acoustic', 'the acoustic kit kick (beater + shell)', 34, 0.38),
    a('Room', 'deeper acoustic kick, longer shell ring', 31, 0.6),
    k('Knock', 'short woody knock, very little low end', 38, 0.14, 0.85, { startRatio: 3, sweep: 0.02, click: 0.7, clickHz: 3000, knock: 0.6 }),
  ]],
  ['808', [
    e8('808 Long', 'long tuned 808 — follows the song key', 33, 1.1),
    e8('Trap 808', 'very long 808 boom', 31, 1.6),
    k('Sub', 'deep, almost no click — felt more than heard', 28, 1.2, 0.85, { startRatio: 1.8, sweep: 0.15, click: 0.05 }),
    e8('808 Short', 'short 808 that leaves room for the bass', 33, 0.45),
    e8('808 Punch', 'harder attack with a click on top', 31, 0.7, 0.8, { startRatio: 3, sweep: 0.03, click: 0.4 }),
    e8('808 Dirty', 'driven 808, grit on the tail', 33, 1.0, 0.7, { drive: 0.9 }),
    e8('808 Deep', 'low E 808, long and heavy', 28, 1.4),
    e8('808 Boomy', 'slower drop, huge low F', 29, 2.0, 0.8, { sweep: 0.06 }),
    e8('808 Slide', 'long downward slide into the note', 31, 1.2, 0.8, { startRatio: 4, sweep: 0.15 }),
  ]],
  ['Techno', [
    k('Techno', 'driven body with a mid knock', 31, 0.55, 0.75, { startRatio: 4, sweep: 0.06, click: 0.4, drive: 0.5, knock: 0.3 }),
    k('Hard', 'big click and heavy drive', 34, 0.4, 0.75, { startRatio: 5, sweep: 0.05, click: 0.7, clickHz: 5000, drive: 0.8 }),
    k('Gabber', 'very fast drop, maximum drive', 36, 0.3, 0.65, { startRatio: 6, sweep: 0.025, click: 0.8, clickHz: 5000, drive: 1 }),
    k('Rumble', 'long distorted low tail', 29, 1.4, 0.7, { startRatio: 2.2, sweep: 0.1, click: 0.15, drive: 0.6 }),
    k('Industrial', 'triangle body through heavy distortion', 31, 0.45, 0.65, { wave: 'triangle', startRatio: 4, sweep: 0.04, click: 0.6, clickHz: 1800, drive: 1 }),
    k('Berlin', 'long rolling kick with a little knock', 31, 0.6, 0.75, { startRatio: 3.8, sweep: 0.07, click: 0.3, drive: 0.4, knock: 0.15 }),
    k('Warehouse', 'big, saturated low F', 29, 0.8, 0.7, { startRatio: 3, sweep: 0.08, click: 0.3, drive: 0.7 }),
    k('Minimal', 'tiny, dry and bright', 36, 0.2, 0.85, { startRatio: 2.5, sweep: 0.03, click: 0.2, clickHz: 6000 }),
    k('Acid', 'snappy drop, driven knock', 33, 0.4, 0.7, { startRatio: 5, sweep: 0.04, click: 0.35, drive: 0.65, knock: 0.4 }),
  ]],
  ['House', [
    k('House', 'clean four-on-the-floor kick, crisp top', 33, 0.5, 0.8, { startRatio: 3.5, sweep: 0.05, click: 0.35, clickHz: 3500, drive: 0.15 }),
    k('Deep House', 'round and warm, soft click', 31, 0.55, 0.8, { startRatio: 3, sweep: 0.07, click: 0.2, drive: 0.1 }),
    k('Garage', 'short and bouncy, bright click', 34, 0.3, 0.8, { startRatio: 4, sweep: 0.035, click: 0.45, clickHz: 4500 }),
    a('Disco', 'acoustic-style kick, short and dry', 33, 0.3),
    k('Tech House', 'tight body, click and a little knock', 33, 0.45, 0.75, { startRatio: 3.8, sweep: 0.05, click: 0.5, drive: 0.3, knock: 0.2 }),
    k('Chicago', 'drum-machine grit, triangle body', 31, 0.4, 0.8, { wave: 'triangle', startRatio: 3, sweep: 0.06, click: 0.3, clickHz: 2000, drive: 0.3 }),
    k('Soulful', 'long, gentle, round', 29, 0.6, 0.8, { startRatio: 2.5, sweep: 0.08, click: 0.15 }),
    k('Jackin', 'punchy and a bit loud', 34, 0.35, 0.8, { startRatio: 4.2, sweep: 0.04, click: 0.55, clickHz: 3800, drive: 0.2 }),
    k('Afro House', 'warm body with a wooden knock', 31, 0.5, 0.8, { startRatio: 3, sweep: 0.05, click: 0.25, knock: 0.35 }),
  ]],
  ['Hip Hop', [
    k('Lo-fi', 'triangle body, dull click, saturated', 31, 0.35, 0.8, { wave: 'triangle', click: 0.35, clickHz: 900, drive: 0.5 }),
    a('Boom Bap', 'fat acoustic-style kick', 31, 0.4),
    k('Dusty', 'old-sampler feel, muffled', 31, 0.4, 0.8, { wave: 'triangle', startRatio: 3, sweep: 0.06, click: 0.4, clickHz: 1200, drive: 0.45 }),
    k('Trap Kick', 'short and punchy, sits on top of an 808', 34, 0.25, 0.8, { startRatio: 5, sweep: 0.03, click: 0.6, clickHz: 4500, drive: 0.2 }),
    k('Drill', 'hard, quick, a bit of drive', 33, 0.3, 0.8, { startRatio: 4.5, sweep: 0.035, click: 0.5, drive: 0.35 }),
    k('West Coast', 'long, smooth low F', 29, 0.6, 0.8, { startRatio: 2.8, sweep: 0.09, click: 0.3 }),
    k('Vinyl', 'crunchy and dark', 31, 0.35, 0.75, { wave: 'triangle', startRatio: 3, click: 0.5, clickHz: 700, drive: 0.6 }),
    k('Knocker', 'short knock that cuts through', 36, 0.22, 0.85, { startRatio: 3, sweep: 0.025, click: 0.65, clickHz: 2800, knock: 0.45 }),
    a('Jazz Kick', 'small, open acoustic kick', 36, 0.28),
  ]],
];

const SN_DEFS: [string, Def[]][] = [
  ['Classic', [
    sn('Classic', 'the original electronic snare', 54, 0.22, 0.8),
    sn('Crisp', 'bright wires, light body', 57, 0.2, 0.8, { noiseHz: 3000, noise: 0.8, body: 0.4 }),
    sn('Fat', 'big low body, darker wires', 52, 0.3, 0.8, { body: 0.8, bodyDecay: 0.15, noiseHz: 1200 }),
    sn('Tight', 'short and snappy', 59, 0.12, 0.85, { body: 0.5, noise: 0.6, noiseHz: 2500, click: 0.4 }),
    sn('Snappy', 'sharp crack on top', 55, 0.18, 0.8, { click: 0.6, clickHz: 5000, noise: 0.75, noiseHz: 2200 }),
    sn('Rimmy', 'mostly rim and stick', 60, 0.1, 0.8, { body: 0.7, startRatio: 1.2, noise: 0.35, noiseHz: 4000, click: 0.5 }),
    { name: 'Acoustic', desc: 'the acoustic kit snare (no set pitch)', voice: 'asnare', rootNote: 38, decay: 0.2, gain: 0.8 },
    sn('Brushed', 'soft brush swish', 55, 0.35, 0.85, { body: 0.15, noise: 0.5, noiseType: 'bandpass', noiseHz: 5000, noiseQ: 0.4, startRatio: 1.1 }),
    sn('Ringy', 'open snare with a ring', 54, 0.25, 0.8, { ring: 0.35, bodyDecay: 0.2 }),
  ]],
  ['808', [
    sn('808 Snare', 'two tones and a hiss, the drum-machine classic', 54, 0.2, 0.8, { wave: 'sine', ring: 0.4, noiseHz: 2000, noise: 0.6 }),
    sn('808 Snap', 'short, bright 808', 57, 0.12, 0.8, { wave: 'sine', ring: 0.3, click: 0.5, noiseHz: 3000 }),
    sn('808 Long', 'longer hiss tail', 54, 0.4, 0.8, { wave: 'sine', ring: 0.4, noise: 0.55 }),
    sn('808 Low', 'deeper tones', 50, 0.25, 0.8, { wave: 'sine', ring: 0.35, noiseHz: 1500 }),
    sn('808 Clap', '808 snare layered with a clap', 54, 0.25, 0.8, { wave: 'sine', ring: 0.3, clap: 0.7, noise: 0.3 }),
    sn('808 Dirty', 'driven 808 snare', 55, 0.22, 0.75, { wave: 'sine', ring: 0.35, drive: 0.7 }),
    sn('808 Tight', 'very short 808', 59, 0.1, 0.8, { wave: 'sine', ring: 0.25, noise: 0.5, noiseHz: 3500 }),
    sn('808 Rim', 'rim shot style', 62, 0.07, 0.8, { wave: 'sine', startRatio: 1.1, body: 0.8, noise: 0.2, noiseHz: 5000, click: 0.6 }),
    sn('808 Soft', 'gentle, filtered hiss', 52, 0.2, 0.85, { wave: 'sine', ring: 0.3, noise: 0.35, noiseType: 'bandpass', noiseHz: 3000 }),
  ]],
  ['Techno', [
    sn('Techno', 'driven with a crack', 55, 0.25, 0.75, { drive: 0.5, noiseHz: 2200, click: 0.3 }),
    sn('Industrial', 'heavy distortion, loud wires', 54, 0.3, 0.65, { drive: 1, noise: 0.8, noiseHz: 1400, body: 0.7 }),
    sn('Noise Burst', 'almost all noise', 57, 0.18, 0.75, { body: 0.2, noise: 0.9, noiseHz: 900 }),
    sn('Metallic', 'ringing, metallic top', 60, 0.2, 0.75, { ring: 0.5, bodyDecay: 0.18, noiseHz: 6000, noise: 0.5 }),
    sn('Gated', 'loud then cut short', 55, 0.15, 0.8, { noise: 0.85, noiseHz: 1800, bodyDecay: 0.08 }),
    sn('Rave Clap', 'snare-clap hybrid', 54, 0.25, 0.75, { clap: 0.9, body: 0.25, noise: 0.3 }),
    sn('Distorted', 'saturated low snare', 52, 0.28, 0.7, { drive: 0.8, body: 0.7, noiseHz: 1600 }),
    sn('Minimal Rim', 'tiny dry rim', 62, 0.08, 0.85, { startRatio: 1.1, body: 0.8, noise: 0.15, noiseHz: 5000, click: 0.4 }),
    sn('Berlin', 'long, driven, a little ring', 54, 0.35, 0.75, { drive: 0.35, noiseHz: 2500, noise: 0.7, ring: 0.2 }),
  ]],
  ['House', [
    sn('House', 'snare with a clap layer', 55, 0.2, 0.8, { clap: 0.5, noise: 0.55, noiseHz: 2500 }),
    sn('Deep House', 'warm body, soft clap', 52, 0.25, 0.8, { body: 0.6, noise: 0.5, noiseHz: 1800, clap: 0.3 }),
    sn('Garage', 'quick and crisp', 57, 0.15, 0.8, { click: 0.5, noiseHz: 3500, noise: 0.7 }),
    sn('Disco', 'bright, band-passed wires', 55, 0.28, 0.8, { noiseType: 'bandpass', noiseHz: 3800, noiseQ: 0.5, noise: 0.75, body: 0.5 }),
    sn('Tech House', 'clap, crack and a bit of drive', 55, 0.18, 0.75, { clap: 0.6, click: 0.3, drive: 0.2 }),
    sn('Chicago', 'drum-machine grit', 54, 0.22, 0.8, { wave: 'triangle', drive: 0.35, noiseHz: 2000 }),
    sn('Soulful', 'soft and airy', 53, 0.3, 0.8, { body: 0.45, noise: 0.55, noiseType: 'bandpass', noiseHz: 4200, noiseQ: 0.4 }),
    sn('Jackin', 'big clap, bit of crack', 57, 0.2, 0.8, { clap: 0.7, noise: 0.4, click: 0.3 }),
    sn('Afro', 'woody, ringing, little noise', 59, 0.14, 0.8, { body: 0.75, ring: 0.3, noise: 0.3, noiseHz: 4500, startRatio: 1.3 }),
  ]],
  ['Hip Hop', [
    sn('Boom Bap', 'fat, crunchy, low', 52, 0.28, 0.75, { body: 0.7, noiseHz: 1300, noise: 0.75, drive: 0.3 }),
    sn('Lo-fi', 'muffled and saturated', 54, 0.25, 0.8, { wave: 'triangle', noiseType: 'lowpass', noiseHz: 4500, noise: 0.6, drive: 0.45 }),
    sn('Dusty', 'old-sampler snare', 53, 0.22, 0.8, { noiseType: 'bandpass', noiseHz: 2600, noiseQ: 0.6, drive: 0.4, body: 0.5 }),
    sn('Trap Snare', 'clap and crack', 57, 0.16, 0.8, { clap: 0.5, click: 0.4, noiseHz: 3000 }),
    sn('Drill', 'short, hard, ringing', 59, 0.14, 0.8, { click: 0.55, noiseHz: 3500, noise: 0.75, ring: 0.2 }),
    sn('West Coast', 'big clap-snare', 55, 0.25, 0.8, { clap: 0.8, body: 0.3, noise: 0.3 }),
    sn('Vinyl', 'dark and crunchy', 54, 0.24, 0.75, { noiseType: 'lowpass', noiseHz: 3500, drive: 0.55, wave: 'triangle' }),
    sn('Crack', 'loud stick crack', 60, 0.12, 0.8, { click: 0.7, clickHz: 3500, body: 0.6, noise: 0.7, noiseHz: 2500 }),
    sn('Jazz Brush', 'quiet brush sweep', 55, 0.4, 0.85, { body: 0.1, noise: 0.45, noiseType: 'bandpass', noiseHz: 6000, noiseQ: 0.3 }),
  ]],
];

export type SoundFamily = 'kick' | 'snare';
type Category = { name: string; sounds: PadSound[] };
const build = (defs: [string, Def[]][]): Category[] => defs.map(([name, d]) => ({ name, sounds: d.map((x) => ({ ...x, key: x.name })) }));
export const LIBRARIES: Record<SoundFamily, { label: string; categories: Category[]; sounds: PadSound[] }> = {
  kick: { label: 'Kick', categories: build(KICK_DEFS), sounds: [] },
  snare: { label: 'Snare', categories: build(SN_DEFS), sounds: [] },
};
for (const l of Object.values(LIBRARIES)) l.sounds = l.categories.flatMap((c) => c.sounds);
export const KICK_CATEGORIES = LIBRARIES.kick.categories;
export const KICK_SOUNDS = LIBRARIES.kick.sounds;
export const CUSTOM_CATEGORY = 'Custom';
export const CUSTOM_SLOTS = 9;

/** A user-saved slot (synced to the account; the pad that uses it carries its full settings). */
export interface CustomKick { id: string; name: string; pad: Partial<DrumPad> }
export type CustomSound = CustomKick;

export function customSound(c: CustomSound, family: SoundFamily = 'kick'): PadSound {
  const p = c.pad;
  const n = p.rootNote ?? 31;
  return { key: `custom:${c.id}`, name: c.name, desc: p.voice === 'sample' ? 'your sample' : `your saved ${family}${p.pitched ? ' · ' + NOTE[n % 12] + (Math.floor(n / 12) - 1) : ''}`, voice: p.voice ?? family, rootNote: n, decay: p.decay ?? 0.3, gain: p.gain ?? 0.8, shape: p.shape, pad: p };
}

/** What gets saved into a custom slot: everything about the sound, nothing about its place in the kit. */
export function snapshotPad(pad: DrumPad): Partial<DrumPad> {
  const { id: _id, name: _name, preset: _preset, role: _role, ...rest } = structuredClone(pad);
  return rest;
}

/** Which library (if any) a pad gets: by voice or name, or a pad already using one of its sounds. */
export function familyOf(pad: DrumPad): SoundFamily | null {
  if (pad.role) return pad.role;
  if (pad.voice === 'kick' || pad.voice === 'akick' || /kick/i.test(pad.name)) return 'kick';
  if (pad.voice === 'snare' || pad.voice === 'asnare' || /snare/i.test(pad.name)) return 'snare';
  if (pad.preset) for (const f of ['kick', 'snare'] as SoundFamily[]) if (LIBRARIES[f].sounds.some((s) => s.key === pad.preset)) return f;
  return null;
}
export function isKickPad(pad: DrumPad): boolean { return familyOf(pad) === 'kick'; }

/** The pad with a sound applied (keeps the pad's id, name and position in the kit). */
export function withSound(pad: DrumPad, s: PadSound): DrumPad {
  const role = familyOf(pad) ?? undefined;
  if (s.pad) return { ...structuredClone(s.pad), id: pad.id, name: pad.name, preset: s.key, role } as DrumPad;
  const next: DrumPad = { ...pad, voice: s.voice, pitched: canPitch(s.voice), rootNote: s.rootNote, tuneCents: 0, decay: s.decay, gain: s.gain, assetId: null, sourceTuning: '432', preset: s.key, role };
  if (s.shape) next.shape = { ...s.shape }; else delete next.shape;
  delete next.start; delete next.end; delete next.matchTempo;
  return next;
}

/** Which sound the pad currently is (its key), including the original sounds of older projects. */
export function currentSound(pad: DrumPad): string | null {
  if (pad.preset) return pad.preset;
  if ((pad.voice === 'kick' || pad.voice === 'snare') && !pad.shape) return 'Classic';
  if (pad.voice === 'akick' || pad.voice === 'asnare') return 'Acoustic';
  return null;
}

/** The category a sound key lives in (Custom for user slots). */
export function categoryOf(key: string | null, family: SoundFamily = 'kick'): string {
  if (key?.startsWith('custom:')) return CUSTOM_CATEGORY;
  const cats = LIBRARIES[family].categories;
  return cats.find((c) => c.sounds.some((s) => s.key === key))?.name ?? cats[0].name;
}
