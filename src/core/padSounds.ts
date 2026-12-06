import type { DrumPad, DrumVoice, KickShape } from './types';

/**
 * Kick sound library (click to preview, double-click to keep). Every built-in sound is synthesized in the browser
 * (provenance: SOUNDS.md — no samples, nothing licensed) and sits on a note of the A4 = 432 Hz grid, so choosing
 * one keeps “All beats at 432”. Root notes: E1 28 · F1 29 · G1 31 · A1 33 · A#1 34 · C2 36 · D2 38.
 * Sounds are grouped in categories of 9; the “Custom” category holds the user's own saved kicks (see store/customKicks).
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
const e8 = (name: string, desc: string, rootNote: number, decay: number, gain = 0.8, shape?: KickShape): Def => ({ name, desc, voice: '808', rootNote, decay, gain, shape });

// an array, not an object: a key like '808' would be sorted first by JS
const DEFS: [string, Def[]][] = [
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

export const KICK_CATEGORIES: { name: string; sounds: PadSound[] }[] =
  DEFS.map(([name, defs]) => ({ name, sounds: defs.map((d) => ({ ...d, key: d.name })) }));
export const CUSTOM_CATEGORY = 'Custom';
export const CUSTOM_SLOTS = 9;
/** every built-in kick, flat */
export const KICK_SOUNDS: PadSound[] = KICK_CATEGORIES.flatMap((c) => c.sounds);

/** A user-saved kick slot (stored on this device; the pad that uses it carries its full settings). */
export interface CustomKick { id: string; name: string; pad: Partial<DrumPad> }

export function customSound(c: CustomKick): PadSound {
  const p = c.pad;
  return { key: `custom:${c.id}`, name: c.name, desc: p.voice === 'sample' ? 'your sample' : `your saved kick${p.pitched ? ' · ' + NOTE[(p.rootNote ?? 31) % 12] + (Math.floor((p.rootNote ?? 31) / 12) - 1) : ''}`, voice: p.voice ?? 'kick', rootNote: p.rootNote ?? 31, decay: p.decay ?? 0.45, gain: p.gain ?? 0.8, shape: p.shape, pad: p };
}

/** What gets saved into a custom slot: everything about the sound, nothing about its place in the kit. */
export function snapshotPad(pad: DrumPad): Partial<DrumPad> {
  const { id: _id, name: _name, preset: _preset, ...rest } = structuredClone(pad);
  return rest;
}

/** Does this pad get the kick library? Kicks by voice or name, or any pad already using one of its sounds. */
export function isKickPad(pad: DrumPad): boolean {
  return pad.voice === 'kick' || pad.voice === 'akick' || /kick/i.test(pad.name)
    || !!pad.preset && (pad.preset.startsWith('custom:') || KICK_SOUNDS.some((s) => s.key === pad.preset));
}

/** The pad with a sound applied (keeps the pad's id, name and position in the kit). */
export function withSound(pad: DrumPad, s: PadSound): DrumPad {
  if (s.pad) return { ...structuredClone(s.pad), id: pad.id, name: pad.name, preset: s.key } as DrumPad;
  const next: DrumPad = { ...pad, voice: s.voice, pitched: true, rootNote: s.rootNote, tuneCents: 0, decay: s.decay, gain: s.gain, assetId: null, sourceTuning: '432', preset: s.key };
  if (s.shape) next.shape = { ...s.shape }; else delete next.shape;
  delete next.start; delete next.end; delete next.matchTempo;
  return next;
}

/** Which sound the pad currently is (its key), including the original kicks of older projects. */
export function currentSound(pad: DrumPad): string | null {
  if (pad.preset) return pad.preset;
  if (pad.voice === 'kick' && !pad.shape) return 'Classic';
  if (pad.voice === 'akick') return 'Acoustic';
  return null;
}

/** The category a sound key lives in (Custom for user slots). */
export function categoryOf(key: string | null): string {
  if (key?.startsWith('custom:')) return CUSTOM_CATEGORY;
  return KICK_CATEGORIES.find((c) => c.sounds.some((s) => s.key === key))?.name ?? KICK_CATEGORIES[0].name;
}
