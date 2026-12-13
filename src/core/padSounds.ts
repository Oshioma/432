import type { DrumPad, DrumVoice, KickShape, SynthParams } from './types';
import { canPitch } from './drumPitch';
import { RECORDED, type RecordedSound } from './recordedSounds';
import { LOFI_DRUMS } from './lofiDrums';

/**
 * Pad sound libraries — kicks and snares (click to preview, double-click to keep). Every built-in sound is synthesized in the browser
 * (provenance: SOUNDS.md), except the “Recorded” category (CC0 recordings), and sits on a note of the A4 = 432 Hz grid, so choosing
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
  /** built-in recorded sounds (CC0): where the sample is served from; its asset id is pad.assetId (content hash) */
  file?: string;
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
  ['Synthwave', [
    k('Neon Kick', 'bright 80s drum-machine kick', 33, 0.35, 0.8, { startRatio: 4, sweep: 0.04, click: 0.5, clickHz: 3500 }),
    k('Retrowave', 'round with a click, slight drive', 31, 0.45, 0.8, { startRatio: 3.5, sweep: 0.06, click: 0.4, drive: 0.2 }),
    k('Outrun', 'punchy and driven', 34, 0.3, 0.75, { startRatio: 4.5, sweep: 0.035, click: 0.55, drive: 0.4 }),
    a('Arena Kick', 'big live-room kick', 29, 0.55),
    k('Tape Deck', 'triangle body, soft saturation', 31, 0.4, 0.8, { wave: 'triangle', startRatio: 3, click: 0.3, clickHz: 1500, drive: 0.3 }),
    k('Pad Kick', 'electronic drum-pad thump with a long sweep', 36, 0.3, 0.8, { startRatio: 5, sweep: 0.08, click: 0.2 }),
    k('Laser Drop', 'long pitch dive', 31, 0.5, 0.8, { startRatio: 7, sweep: 0.15, click: 0.1 }),
    k('Night Drive', 'deep and smooth', 28, 0.7, 0.85, { startRatio: 2.5, sweep: 0.08, click: 0.15 }),
    e8('Chrome 808', 'short, bright 808', 33, 0.5, 0.8, { startRatio: 3, sweep: 0.03, click: 0.3 }),
  ]],
  ['Drum & Bass', [
    k('Rolling Kick', 'tight, punchy, for fast breaks', 34, 0.22, 0.8, { startRatio: 4.5, sweep: 0.03, click: 0.6, clickHz: 4500 }),
    a('Amen Kick', 'breakbeat acoustic kick', 33, 0.25),
    k('Neuro', 'driven, mid-heavy', 33, 0.3, 0.7, { startRatio: 5, sweep: 0.035, click: 0.5, drive: 0.7, knock: 0.3 }),
    k('Liquid Kick', 'soft, round, quick', 36, 0.25, 0.85, { startRatio: 3, sweep: 0.04, click: 0.3 }),
    k('Jump Up', 'hard click, short body', 36, 0.2, 0.8, { startRatio: 6, sweep: 0.025, click: 0.75, clickHz: 5000 }),
    k('Jungle Thud', 'dusty low thud', 29, 0.35, 0.8, { wave: 'triangle', startRatio: 3, click: 0.35, clickHz: 1100, drive: 0.35 }),
    e8('Reese Sub', 'long sub under the bass', 28, 1.3, 0.8, { startRatio: 1.5, sweep: 0.06 }),
    k('Halftime', 'big, slow, heavy', 29, 0.6, 0.75, { startRatio: 3, sweep: 0.07, click: 0.45, drive: 0.5 }),
    k('Step Kick', 'light and quick', 38, 0.15, 0.85, { startRatio: 3, sweep: 0.02, click: 0.5, clickHz: 3500 }),
  ]],
  ['Latin', [
    k('Dembow Kick', 'punchy reggaeton kick', 33, 0.35, 0.8, { startRatio: 4, sweep: 0.045, click: 0.45, drive: 0.2 }),
    e8('Dembow 808', 'short 808 for dembow', 31, 0.55),
    k('Cumbia', 'soft, round', 31, 0.3, 0.85, { startRatio: 2.5, sweep: 0.05, click: 0.2 }),
    a('Bombo', 'deep folk bass drum', 28, 0.7),
    k('Baile', 'hard funk kick', 34, 0.3, 0.75, { startRatio: 5, sweep: 0.035, click: 0.6, drive: 0.5 }),
    k('Moombah', 'fat, slow kick', 29, 0.5, 0.8, { startRatio: 3.5, sweep: 0.07, click: 0.35, drive: 0.25 }),
    k('Salsa Thump', 'woody knock', 36, 0.2, 0.85, { startRatio: 2.5, sweep: 0.02, click: 0.4, knock: 0.4 }),
    e8('Perreo', 'long, boomy 808', 29, 1.2),
    k('Bossa', 'very soft and short', 33, 0.22, 0.85, { startRatio: 2, sweep: 0.04, click: 0.1 }),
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
  ['Gated 80s', [
    sn('Gated Verb', 'huge gated 80s snare', 54, 0.35, 0.75, { body: 0.7, noise: 0.9, noiseHz: 1500, bodyDecay: 0.15 }),
    sn('Power Snare', 'big arena body with a ring', 52, 0.3, 0.75, { body: 0.8, ring: 0.25, noiseHz: 1800, drive: 0.3 }),
    sn('Pad Snare', 'electronic drum-pad snare', 57, 0.25, 0.8, { wave: 'sine', startRatio: 2, sweep: 0.03, body: 0.7, bodyDecay: 0.18, noise: 0.5 }),
    sn('Digital Snare', 'crisp early-digital snare', 55, 0.2, 0.8, { noiseHz: 3000, noise: 0.8, click: 0.4 }),
    sn('Hair Metal', 'bright, ringing, driven', 57, 0.3, 0.7, { ring: 0.35, drive: 0.5, noiseHz: 2500 }),
    sn('Neon Snap', 'short bright snap', 59, 0.15, 0.8, { click: 0.6, noiseHz: 3500, noise: 0.75 }),
    sn('Ballad', 'soft, long, roomy', 53, 0.45, 0.8, { body: 0.5, noise: 0.6, noiseType: 'bandpass', noiseHz: 3000, noiseQ: 0.4 }),
    sn('Big Room', 'huge clap-snare', 54, 0.4, 0.75, { clap: 0.6, noise: 0.7, body: 0.5 }),
    sn('Mixtape', 'dull, saturated 80s', 54, 0.3, 0.75, { noiseType: 'lowpass', noiseHz: 4000, drive: 0.5 }),
  ]],
  ['Jungle', [
    sn('Amen Snare', 'crunchy breakbeat snare', 55, 0.2, 0.75, { body: 0.6, noiseHz: 2000, noise: 0.8, drive: 0.35, click: 0.3 }),
    sn('Think Break', 'bright break snare', 57, 0.18, 0.8, { noiseHz: 2800, noise: 0.85, click: 0.35 }),
    sn('Ragga', 'tight and ringing', 59, 0.15, 0.8, { ring: 0.3, click: 0.45, noiseHz: 3000 }),
    sn('Tech Step', 'driven and dark', 54, 0.22, 0.7, { drive: 0.7, noiseHz: 1400, body: 0.6 }),
    sn('Liquid Snare', 'soft and airy', 55, 0.25, 0.8, { body: 0.45, noise: 0.6, noiseType: 'bandpass', noiseHz: 4500, noiseQ: 0.5 }),
    sn('Neurofunk', 'metallic and hard', 57, 0.2, 0.7, { ring: 0.4, drive: 0.6, click: 0.4 }),
    sn('Ghost Note', 'very quiet and short', 57, 0.08, 0.5, { body: 0.4, noise: 0.5, noiseHz: 3500 }),
    sn('Dread Rim', 'rim and stick', 62, 0.08, 0.8, { startRatio: 1.1, body: 0.8, noise: 0.2, noiseHz: 4500, click: 0.6 }),
    sn('Halftime Snare', 'huge, slow, roomy', 52, 0.4, 0.75, { body: 0.7, noise: 0.8, noiseHz: 1600, clap: 0.3 }),
  ]],
  ['Reggaeton', [
    sn('Dembow', 'the dembow snare', 57, 0.15, 0.8, { click: 0.5, noiseHz: 3000, noise: 0.7, clap: 0.3 }),
    sn('Perreo Snap', 'snappy clap-snare', 59, 0.12, 0.8, { clap: 0.5, click: 0.4 }),
    sn('Timbal', 'high and ringing', 62, 0.18, 0.8, { ring: 0.45, body: 0.8, noise: 0.25, noiseHz: 5000, startRatio: 1.2 }),
    sn('Moombah Snare', 'fat and slow', 53, 0.3, 0.75, { body: 0.7, noiseHz: 1500, clap: 0.4 }),
    sn('Bachata', 'soft and woody', 57, 0.14, 0.85, { body: 0.7, noise: 0.3, noiseHz: 4000, click: 0.3 }),
    sn('Cumbia Snare', 'light and bright', 59, 0.16, 0.8, { noiseHz: 3500, noise: 0.7, body: 0.4 }),
    sn('Baile Funk', 'loud, driven clap-snare', 55, 0.2, 0.7, { clap: 0.6, drive: 0.5 }),
    sn('Clave Rim', 'short wooden rim', 62, 0.06, 0.8, { startRatio: 1.05, body: 0.9, noise: 0.1, noiseHz: 5000, click: 0.4 }),
    sn('Tropical', 'airy and ringing', 57, 0.22, 0.8, { ring: 0.3, noiseType: 'bandpass', noiseHz: 5000, noiseQ: 0.5, noise: 0.6 }),
  ]],
];


// ---- claps, closed hats, open hats: noise instruments with no set note (they need no tuning to be “at 432”)
const cl = (name: string, desc: string, decay: number, shape?: KickShape, gain = 0.8): Def => ({ name, desc, voice: 'clap', rootNote: 39, decay, gain, shape });
const hh = (name: string, desc: string, decay: number, shape?: KickShape, gain = 0.7): Def => ({ name, desc, voice: 'hat', rootNote: 42, decay, gain, shape });
const oh = (name: string, desc: string, decay: number, shape?: KickShape, gain = 0.65): Def => ({ name, desc, voice: 'openhat', rootNote: 46, decay, gain, shape });

const CLAP_DEFS: [string, Def[]][] = [
  ['Classic', [
    cl('Classic', 'the original clap', 0.25), cl('Tight', 'short and close', 0.12, { spread: 0.008, noiseHz: 1300 }),
    cl('Big', 'more hands, longer tail', 0.35, { bursts: 4, spread: 0.013, body: 1.2 }), cl('Bright', 'higher, sharper', 0.22, { noiseHz: 2000, noiseQ: 1.5 }),
    cl('Dark', 'low and soft', 0.25, { noiseHz: 800, noiseQ: 0.9 }), cl('Wide', 'hands spread further apart', 0.25, { bursts: 4, spread: 0.018 }),
    cl('Snap', 'quick with a crack', 0.1, { bursts: 2, spread: 0.006, click: 0.5 }), cl('Room', 'clap in a room', 0.5, { body: 0.8, noiseQ: 0.7 }),
    cl('Single', 'one clean hit', 0.15, { bursts: 1, noiseHz: 1400 }),
  ]],
  ['808', [
    cl('808 Clap', 'the drum-machine clap', 0.22, { noiseHz: 1000, noiseQ: 1.4, spread: 0.01 }), cl('808 Long', 'long reverb-like tail', 0.45, { noiseHz: 1000, noiseQ: 1.4 }),
    cl('808 Short', 'tight 808 clap', 0.1, { noiseHz: 1000, noiseQ: 1.4 }), cl('808 Bright', 'higher 808 clap', 0.22, { noiseHz: 1600, noiseQ: 1.4 }),
    cl('808 Low', 'lower 808 clap', 0.25, { noiseHz: 750, noiseQ: 1.4 }), cl('808 Dirty', 'driven 808 clap', 0.22, { noiseHz: 1000, noiseQ: 1.4, drive: 0.7 }, 0.7),
    cl('808 Wide', 'spread-out 808 clap', 0.25, { noiseHz: 1000, bursts: 4, spread: 0.016 }), cl('808 Tight', 'two quick hands', 0.12, { noiseHz: 1000, bursts: 2, spread: 0.008 }),
    cl('808 Snap', '808 clap with a crack', 0.15, { noiseHz: 1000, click: 0.5 }),
  ]],
  ['Techno', [
    cl('Techno', 'driven, mid-heavy', 0.25, { drive: 0.4, noiseHz: 1300 }, 0.75), cl('Industrial', 'heavy distortion', 0.3, { drive: 1, noiseHz: 900 }, 0.65),
    cl('Metal Clap', 'clap with a metallic ring', 0.25, { metal: 0.5, noiseHz: 1800 }), cl('Gated', 'loud tail cut short', 0.12, { body: 1.4 }),
    cl('Noisy', 'wide noise clap', 0.25, { noiseType: 'highpass', noiseHz: 1500, noiseQ: 0.6 }), cl('Distant', 'far away, washy', 0.55, { noiseHz: 900, noiseQ: 0.7, body: 0.6, noise: 0.7 }),
    cl('Rave', 'five hands, big', 0.3, { bursts: 5, spread: 0.009, noiseHz: 1400 }), cl('Minimal', 'tiny dry clap', 0.08, { bursts: 2, spread: 0.007, noiseHz: 2200 }),
    cl('Warehouse', 'long, saturated', 0.6, { drive: 0.3, noiseHz: 1000, body: 0.9 }, 0.75),
  ]],
  ['House', [
    cl('House', 'the four-on-the-floor clap', 0.22, { noiseHz: 1250 }), cl('Deep', 'warm and low', 0.3, { noiseHz: 900, body: 0.9 }),
    cl('Garage', 'quick and bright', 0.14, { noiseHz: 1800, spread: 0.009 }), cl('Disco', 'four hands, lively', 0.28, { bursts: 4, spread: 0.012, noiseHz: 1500 }),
    cl('Tech House', 'clap with a click', 0.18, { click: 0.3, noiseHz: 1400 }), cl('Chicago', 'drum-machine grit', 0.25, { drive: 0.35, noiseHz: 1100 }),
    cl('Soulful', 'soft and roomy', 0.35, { noiseQ: 0.8, noiseHz: 1300, noise: 0.85 }), cl('Jackin', 'wide and punchy', 0.2, { bursts: 4, spread: 0.015, noiseHz: 1600 }),
    cl('Afro', 'two loose hands', 0.15, { bursts: 2, spread: 0.02, noiseHz: 1700 }),
  ]],
  ['Hip Hop', [
    cl('Boom Bap', 'crunchy, low', 0.25, { drive: 0.3, noiseHz: 1000 }), cl('Lo-fi', 'muffled and saturated', 0.22, { noiseType: 'lowpass', noiseHz: 3000, drive: 0.45 }),
    cl('Dusty', 'old-sampler clap', 0.25, { noiseHz: 1200, noiseQ: 2, drive: 0.4 }), cl('Trap Clap', 'layered with a crack', 0.2, { bursts: 4, spread: 0.01, noiseHz: 1500, click: 0.3 }),
    cl('Drill', 'quick and bright', 0.14, { spread: 0.008, noiseHz: 1900 }), cl('West Coast', 'big and wide', 0.3, { bursts: 4, spread: 0.014, body: 1.2 }),
    cl('Vinyl', 'dark and crunchy', 0.22, { noiseType: 'lowpass', noiseHz: 2200, drive: 0.6 }), cl('Finger Snap', 'a single finger snap', 0.07, { bursts: 1, noiseHz: 2600, noiseQ: 2.5, click: 0.6 }),
    cl('Layered', 'stacked claps', 0.35, { bursts: 5, spread: 0.012, noiseHz: 1300 }),
  ]],
  ['Arena', [
    cl('Stadium', 'huge, many hands', 0.45, { bursts: 6, spread: 0.012, body: 1.2 }), cl('Gated Clap', '80s gated clap', 0.3, { body: 1.4, noiseHz: 1300 }),
    cl('Synth Clap', 'early-digital clap', 0.22, { noiseHz: 1500, noiseQ: 2 }), cl('Arena Echo', 'long echoing tail', 0.7, { body: 0.8, noiseQ: 0.7 }),
    cl('Slam', 'driven and loud', 0.25, { drive: 0.6, bursts: 4 }, 0.7), cl('Hand Stack', 'dense layered clap', 0.3, { bursts: 6, spread: 0.008 }),
    cl('Cheer', 'bright and wide', 0.35, { bursts: 5, spread: 0.016, noiseHz: 1800 }), cl('Gloved', 'muted and dark', 0.2, { noiseHz: 700, noiseQ: 0.8 }),
    cl('Thunderclap', 'low, driven, long', 0.5, { noiseHz: 800, drive: 0.5, body: 1.2 }, 0.7),
  ]],
  ['Breakbeat', [
    cl('Break Clap', 'crunchy break clap', 0.2, { drive: 0.35, noiseHz: 1200 }), cl('Big Beat', 'driven and wide', 0.25, { drive: 0.6, bursts: 4, spread: 0.012 }, 0.7),
    cl('Hardcore', 'fast, bright, driven', 0.15, { noiseHz: 2000, drive: 0.5 }), cl('Skank', 'loose two-hand clap', 0.16, { bursts: 2, spread: 0.022 }),
    cl('Sampler Clap', '12-bit style, dull', 0.2, { noiseType: 'lowpass', noiseHz: 2500, drive: 0.4 }), cl('Breakdown', 'long and roomy', 0.5, { body: 0.9, noiseQ: 0.7 }),
    cl('Chopped', 'short chopped clap', 0.08, { bursts: 2, spread: 0.007, body: 1.3 }), cl('Funky', 'bright four hands', 0.2, { bursts: 4, spread: 0.013, noiseHz: 1700 }),
    cl('Electro Clap', 'clap with a metal edge', 0.22, { metal: 0.4, noiseHz: 1500 }),
  ]],
  ['Amapiano', [
    cl('Log Clap', 'woody and short', 0.12, { noiseHz: 1600, noiseQ: 2, click: 0.4 }), cl('Shaker Clap', 'airy, high-passed', 0.2, { noiseType: 'highpass', noiseHz: 2500, noiseQ: 0.6 }),
    cl('Township', 'loose and lively', 0.22, { bursts: 3, spread: 0.017, noiseHz: 1400 }), cl('Gqom', 'dark and driven', 0.25, { noiseHz: 900, drive: 0.5 }, 0.75),
    cl('Kwaito', 'soft and warm', 0.25, { noiseHz: 1100, noise: 0.85 }), cl('Private School', 'soft, airy, long', 0.35, { noiseHz: 1500, noiseQ: 0.7, noise: 0.8 }),
    cl('Afrobeats', 'crisp and bright', 0.16, { noiseHz: 1900, spread: 0.009 }), cl('Highlife', 'two hands, wide', 0.18, { bursts: 2, spread: 0.018, noiseHz: 1600 }),
    cl('Shaku', 'snappy with a little metal', 0.15, { metal: 0.3, click: 0.3, noiseHz: 1700 }),
  ]],
];

const HAT_DEFS: [string, Def[]][] = [
  ['Classic', [
    hh('Classic', 'the original closed hat', 0.06), hh('Tight', 'very short', 0.03, { noiseHz: 9000 }), hh('Crisp', 'bright and sharp', 0.05, { noiseHz: 10000, noise: 1.1 }),
    hh('Soft', 'gentle, lower', 0.06, { noiseHz: 6000, noise: 0.7 }), hh('Metallic', 'with a metal ring', 0.06, { metal: 0.6 }),
    hh('Dark', 'band-passed, dull', 0.07, { noiseHz: 4500, noiseType: 'bandpass', noiseQ: 1 }), hh('Ticky', 'tiny tick', 0.025, { click: 0.5 }),
    hh('Loose', 'half-open', 0.12), { name: 'Acoustic', desc: 'the acoustic kit hat', voice: 'ahat', rootNote: 42, decay: 0.07, gain: 0.6 },
  ]],
  ['808', [
    hh('808 Hat', 'the drum-machine hat', 0.05, { metal: 0.7, noiseHz: 7000, noise: 0.5 }), hh('808 Tight', 'short 808 hat', 0.03, { metal: 0.6, noise: 0.5 }),
    hh('808 Long', 'longer 808 hat', 0.1, { metal: 0.7, noise: 0.5 }), hh('808 Bright', 'higher metal', 0.05, { metal: 0.6, metalRatio: 1.3, noise: 0.5 }),
    hh('808 Dark', 'lower metal', 0.06, { metal: 0.6, metalRatio: 0.8, noiseHz: 5000, noise: 0.5 }), hh('808 Dirty', 'driven 808 hat', 0.05, { metal: 0.6, drive: 0.6, noise: 0.5 }),
    hh('808 Soft', 'quiet 808 hat', 0.05, { metal: 0.4, noise: 0.5 }), hh('808 Tick', 'tick of metal', 0.02, { metal: 0.5, click: 0.4, noise: 0.5 }),
    hh('808 Pure', 'all metal, no noise', 0.06, { metal: 1, noise: 0 }),
  ]],
  ['Techno', [
    hh('Techno', 'driven and bright', 0.05, { drive: 0.4, noiseHz: 8000 }), hh('Industrial', 'distorted metal', 0.06, { drive: 1, metal: 0.4 }, 0.6),
    hh('Noise', 'wide noise', 0.04, { noiseHz: 5000, noiseQ: 0.5, noise: 1.2 }), hh('Sharp', 'very high, with a tick', 0.03, { noiseHz: 11000, click: 0.3 }),
    hh('Metal', 'high metal ring', 0.07, { metal: 0.8, metalRatio: 1.5 }), hh('Glitch', 'tiny burst', 0.015, { noise: 1.2, noiseHz: 9500 }),
    hh('Gated', 'loud, cut short', 0.08, { noise: 1.1 }), hh('Minimal', 'tiny and quiet', 0.025, { noiseHz: 9500, noise: 0.8 }),
    hh('Rolling', 'longer, with some metal', 0.1, { noiseHz: 7000, metal: 0.3 }),
  ]],
  ['House', [
    hh('House', 'the classic house hat', 0.05, { noiseHz: 8000 }), hh('Deep', 'softer, lower', 0.06, { noiseHz: 6500, noise: 0.8 }),
    hh('Garage', 'quick, with a tick', 0.04, { noiseHz: 9000, click: 0.2 }), hh('Disco', 'longer, a little metal', 0.07, { noiseHz: 7500, metal: 0.3 }),
    hh('Shuffle', 'band-passed shuffle', 0.05, { noiseHz: 8500, noiseType: 'bandpass', noiseQ: 0.9 }), hh('Chicago', 'drum-machine metal', 0.05, { metal: 0.5, drive: 0.3 }),
    hh('Soulful', 'soft and airy', 0.07, { noiseHz: 6000, noise: 0.7 }), hh('Jackin', 'bright and loud', 0.04, { noiseHz: 9500, noise: 1.1 }),
    hh('Afro', 'light metal and tick', 0.05, { noiseHz: 7000, metal: 0.2, click: 0.2 }),
  ]],
  ['Hip Hop', [
    hh('Boom Bap', 'crunchy and low', 0.05, { noiseHz: 6000, drive: 0.3 }), hh('Lo-fi', 'muffled and saturated', 0.06, { noiseType: 'bandpass', noiseHz: 5500, noiseQ: 0.8, drive: 0.5 }),
    hh('Dusty', 'old-sampler hat', 0.05, { noiseHz: 5000, drive: 0.4 }), hh('Trap Hat', 'tight metal hat for rolls', 0.03, { metal: 0.5, noiseHz: 9000 }),
    hh('Drill', 'short, bright metal', 0.03, { metal: 0.6, metalRatio: 1.2 }), hh('West Coast', 'smooth and full', 0.06, { noiseHz: 7000, noise: 0.9 }),
    hh('Vinyl', 'dull and crunchy', 0.06, { noiseType: 'bandpass', noiseHz: 4000, noiseQ: 0.7, drive: 0.5 }), hh('Roll', 'tiny, for fast rolls', 0.02, { noiseHz: 10000 }),
    hh('Crunchy', 'heavily driven', 0.05, { drive: 0.8, noiseHz: 6500 }, 0.6),
  ]],
  ['Electro', [
    hh('Robot', 'pure metal tick', 0.04, { metal: 0.9, noise: 0.2 }), hh('Zap', 'tiny bright burst', 0.02, { noiseHz: 11000, click: 0.4 }),
    hh('Breakdance', 'crisp electro hat', 0.05, { metal: 0.5, noiseHz: 8500 }), hh('Bleep', 'high metal', 0.04, { metal: 0.7, metalRatio: 1.6, noise: 0.3 }),
    hh('Freestyle', 'bright, a bit longer', 0.08, { noiseHz: 9000, metal: 0.3 }), hh('Electro Funk', 'driven metal', 0.05, { metal: 0.6, drive: 0.4 }),
    hh('Mainframe', 'low metal', 0.05, { metal: 0.7, metalRatio: 0.7, noise: 0.3 }), hh('Pixel', 'tiny and lo-fi', 0.03, { noiseType: 'bandpass', noiseHz: 6000, noiseQ: 1.2, drive: 0.4 }),
    hh('Satellite', 'long metal', 0.12, { metal: 0.6, metalRatio: 1.2, noise: 0.4 }),
  ]],
  ['Liquid', [
    hh('Ripple', 'smooth and airy', 0.05, { noiseHz: 8000, noise: 0.8 }), hh('Breakbeat Hat', 'crunchy break hat', 0.05, { noiseHz: 6500, drive: 0.35 }),
    hh('Jungle Tick', 'tiny tick', 0.025, { noiseHz: 10000, click: 0.3 }), hh('Amen Hat', 'dusty break hat', 0.06, { noiseType: 'bandpass', noiseHz: 6000, noiseQ: 0.9, drive: 0.3 }),
    hh('Drizzle', 'soft and high', 0.04, { noiseHz: 10500, noise: 0.6 }), hh('Stepper', 'bright and quick', 0.035, { noiseHz: 9000, noise: 1.1 }),
    hh('Spritz', 'short metal spray', 0.04, { metal: 0.4, noiseHz: 9500 }), hh('Undertow', 'dark, a bit longer', 0.09, { noiseHz: 5000, noise: 0.8 }),
    hh('Tickle', 'very soft tick', 0.02, { noise: 0.5, noiseHz: 9000, click: 0.2 }),
  ]],
  ['Dancehall', [
    hh('Riddim', 'crisp riddim hat', 0.04, { noiseHz: 8500 }), hh('Bashment', 'bright and loud', 0.05, { noiseHz: 9500, noise: 1.15 }),
    hh('Soca', 'quick and shiny', 0.035, { metal: 0.3, noiseHz: 9000 }), hh('Kingston', 'dusty and dull', 0.05, { noiseType: 'bandpass', noiseHz: 5000, noiseQ: 0.8, drive: 0.3 }),
    hh('Shaker Hat', 'soft, shaker-like', 0.07, { noiseType: 'bandpass', noiseHz: 6500, noiseQ: 1, noise: 0.8 }), hh('Dub Tick', 'tiny tick for dub', 0.02, { click: 0.4, noise: 0.6 }),
    hh('Sound System', 'driven metal', 0.05, { metal: 0.5, drive: 0.5 }), hh('Yard', 'loose half-open', 0.1, { noiseHz: 7000 }),
    hh('Calypso', 'bright metal', 0.05, { metal: 0.6, metalRatio: 1.4, noise: 0.5 }),
  ]],
];

const OPEN_DEFS: [string, Def[]][] = [
  ['Classic', [
    oh('Classic', 'the original open hat', 0.35), oh('Short', 'half-open', 0.18), oh('Long', 'long ring', 0.6),
    oh('Bright', 'higher and sharper', 0.35, { noiseHz: 9500 }), oh('Soft', 'gentle, lower', 0.35, { noiseHz: 6000, noise: 0.7 }),
    oh('Metallic', 'with a metal ring', 0.4, { metal: 0.6 }), oh('Dark', 'band-passed, dull', 0.4, { noiseHz: 4500, noiseType: 'bandpass', noiseQ: 0.9 }),
    oh('Sizzle', 'bright and long', 0.5, { noiseHz: 8500, noise: 1.1, metal: 0.2 }), { name: 'Acoustic', desc: 'the acoustic kit open hat', voice: 'ahat', rootNote: 46, decay: 0.45, gain: 0.55 },
  ]],
  ['808', [
    oh('808 Open', 'the drum-machine open hat', 0.35, { metal: 0.7, noise: 0.5 }), oh('808 Long', 'long 808 open hat', 0.7, { metal: 0.7, noise: 0.5 }),
    oh('808 Short', 'short 808 open hat', 0.2, { metal: 0.7, noise: 0.5 }), oh('808 Bright', 'higher metal', 0.35, { metal: 0.6, metalRatio: 1.3, noise: 0.5 }),
    oh('808 Dark', 'lower metal', 0.4, { metal: 0.6, metalRatio: 0.8, noiseHz: 5000, noise: 0.5 }), oh('808 Dirty', 'driven 808 open hat', 0.35, { metal: 0.6, drive: 0.6, noise: 0.5 }),
    oh('808 Soft', 'quiet 808 open hat', 0.35, { metal: 0.4, noise: 0.4 }), oh('808 Pure', 'all metal, no noise', 0.4, { metal: 1, noise: 0 }),
    oh('808 Wash', 'very long wash', 0.9, { metal: 0.5, noise: 0.6 }),
  ]],
  ['Techno', [
    oh('Techno', 'driven and bright', 0.3, { drive: 0.4 }), oh('Industrial', 'distorted metal', 0.4, { drive: 1, metal: 0.4 }, 0.55),
    oh('Noise', 'wide noise', 0.35, { noiseHz: 5000, noiseQ: 0.5, noise: 1.2 }), oh('Metal', 'high metal ring', 0.45, { metal: 0.8, metalRatio: 1.5 }),
    oh('Ride', 'long, ride-like', 0.8, { metal: 0.6, noiseHz: 9000, noise: 0.5 }), oh('Gated', 'loud, cut short', 0.2, { noise: 1.2 }),
    oh('Wash', 'long noise wash', 1.0, { noise: 0.8, noiseHz: 7000 }), oh('Sharp', 'very high', 0.25, { noiseHz: 11000 }),
    oh('Rolling', 'medium, a little metal', 0.5, { metal: 0.3 }),
  ]],
  ['House', [
    oh('House', 'the off-beat house open hat', 0.3, { noiseHz: 8000 }), oh('Deep', 'softer, lower', 0.4, { noiseHz: 6500, noise: 0.8 }),
    oh('Garage', 'short and bright', 0.22, { noiseHz: 9000 }), oh('Disco', 'long, a little metal', 0.45, { noiseHz: 7500, metal: 0.3 }),
    oh('Offbeat', 'loud and bright', 0.25, { noiseHz: 8500, noise: 1.1 }), oh('Chicago', 'drum-machine metal', 0.3, { metal: 0.5, drive: 0.3 }),
    oh('Soulful', 'soft and airy', 0.45, { noiseHz: 6000, noise: 0.7 }), oh('Jackin', 'short and bright', 0.2, { noiseHz: 9500 }),
    oh('Afro', 'light metal', 0.3, { noiseHz: 7000, metal: 0.2 }),
  ]],
  ['Hip Hop', [
    oh('Boom Bap', 'crunchy and low', 0.3, { noiseHz: 6000, drive: 0.3 }), oh('Lo-fi', 'muffled and saturated', 0.35, { noiseType: 'bandpass', noiseHz: 5500, noiseQ: 0.8, drive: 0.5 }),
    oh('Dusty', 'old-sampler open hat', 0.3, { noiseHz: 5000, drive: 0.4 }), oh('Trap Open', 'metal open hat', 0.25, { metal: 0.5, noiseHz: 9000 }),
    oh('Drill', 'short, bright metal', 0.2, { metal: 0.6, metalRatio: 1.2 }), oh('West Coast', 'smooth and full', 0.4, { noiseHz: 7000, noise: 0.9 }),
    oh('Vinyl', 'dull and crunchy', 0.35, { noiseType: 'bandpass', noiseHz: 4000, noiseQ: 0.7, drive: 0.5 }), oh('Splash', 'long splash', 0.6, { noiseHz: 8000, metal: 0.4 }),
    oh('Crunchy', 'heavily driven', 0.3, { drive: 0.8, noiseHz: 6500 }, 0.55),
  ]],
  ['Neon', [
    oh('Afterglow', 'long shimmer', 0.6, { metal: 0.4, noiseHz: 8000 }), oh('Neon Open', 'bright 80s open hat', 0.35, { noiseHz: 9000, metal: 0.3 }),
    oh('Retro Wash', 'tape-dull wash', 0.5, { noiseType: 'bandpass', noiseHz: 5500, noiseQ: 0.7, drive: 0.3 }), oh('Laser Hat', 'high metal', 0.4, { metal: 0.7, metalRatio: 1.5, noise: 0.4 }),
    oh('Gated Open', 'loud then cut', 0.18, { noise: 1.2 }), oh('Sunset', 'soft, long fade', 0.8, { noiseHz: 6500, noise: 0.7 }),
    oh('VHS', 'dull and crunchy', 0.35, { noiseType: 'bandpass', noiseHz: 4500, noiseQ: 0.8, drive: 0.5 }), oh('Arcade', 'lo-fi metal', 0.3, { metal: 0.6, drive: 0.4, noise: 0.3 }),
    oh('Chrome Open', 'bright and metallic', 0.45, { metal: 0.5, noiseHz: 9500 }),
  ]],
  ['Rollers', [
    oh('Roll Out', 'quick open for rolling beats', 0.2, { noiseHz: 9000 }), oh('Break Open', 'crunchy break open hat', 0.3, { noiseHz: 6000, drive: 0.35 }),
    oh('Jungle Wash', 'long dusty wash', 0.6, { noiseType: 'bandpass', noiseHz: 6000, noiseQ: 0.8, drive: 0.3 }), oh('Liquid Open', 'smooth and airy', 0.4, { noiseHz: 8000, noise: 0.8 }),
    oh('Neuro Open', 'driven metal', 0.3, { metal: 0.6, drive: 0.6 }), oh('Amen Open', 'dusty half-open', 0.25, { noiseHz: 5500, drive: 0.4 }),
    oh('Ride Bell', 'bell-like metal', 0.6, { metal: 0.9, metalRatio: 1.3, noise: 0.2 }), oh('Aerosol', 'hissy spray', 0.35, { noiseHz: 10000, noise: 1.1 }),
    oh('Swell', 'long, soft swell', 0.9, { noise: 0.6, noiseHz: 7000 }),
  ]],
  ['Carnival', [
    oh('Parade', 'bright and lively', 0.3, { noiseHz: 9000, metal: 0.2 }), oh('Samba', 'short and shiny', 0.2, { metal: 0.4, noiseHz: 8500 }),
    oh('Bloco', 'loud and wide', 0.35, { noise: 1.15, noiseHz: 7000 }), oh('Mardi', 'metallic and long', 0.5, { metal: 0.6, metalRatio: 1.2 }),
    oh('Riddim Open', 'crisp riddim open hat', 0.25, { noiseHz: 8500 }), oh('Rumba', 'soft and airy', 0.35, { noiseHz: 6500, noise: 0.75 }),
    oh('Festival', 'big wash', 0.7, { metal: 0.3, noise: 0.9 }), oh('Island', 'dull and warm', 0.35, { noiseType: 'bandpass', noiseHz: 5000, noiseQ: 0.8 }),
    oh('Confetti', 'sparkly and high', 0.4, { noiseHz: 10500, metal: 0.3, metalRatio: 1.6 }),
  ]],
];

// ---- shaker (noise, no note), tom (always pitched, on 432 notes) and the 808 pad's bass library (pitched)
const sk = (name: string, desc: string, decay: number, shape?: KickShape, gain = 0.75): Def => ({ name, desc, voice: 'shaker', rootNote: 70, decay, gain, shape });
const tm = (name: string, desc: string, rootNote: number, decay: number, shape?: KickShape, gain = 0.8): Def => ({ name, desc, voice: 'tom', rootNote, decay, gain, shape });
const bs = (name: string, desc: string, rootNote: number, decay: number, shape?: KickShape, gain = 0.8): Def => ({ name, desc, voice: '808', rootNote, decay, gain, shape });

const SHAKER_DEFS: [string, Def[]][] = [
  ['Egg', [
    sk('Eggshell', 'the original shaker', 0.12), sk('Pebble', 'small and tight', 0.07, { noiseHz: 7000 }), sk('Quail', 'bright and quick', 0.06, { noiseHz: 8500, attack: 0.01 }),
    sk('Hatch', 'softer, longer', 0.18, { noiseHz: 5500, noise: 0.8 }), sk('Yolk', 'round and warm', 0.14, { noiseHz: 4500, noiseQ: 1 }), sk('Nest', 'two quick shakes', 0.08, { bursts: 2, spread: 0.05 }),
    sk('Speckle', 'crisp with a tick', 0.08, { click: 0.3, noiseHz: 7500 }), sk('Robin', 'light and airy', 0.1, { noiseType: 'highpass', noiseHz: 6000, noiseQ: 0.7, noise: 0.7 }), sk('Omelette', 'loose and long', 0.25, { attack: 0.04, noise: 0.9 }),
  ]],
  ['Maraca', [
    sk('Maracas', 'pair of maracas', 0.1, { bursts: 2, spread: 0.035, noiseHz: 5000 }), sk('Gourd', 'dry, woody seeds', 0.12, { noiseHz: 4000, noiseQ: 1.2 }), sk('Calabash', 'big and full', 0.2, { noiseHz: 3800, noiseQ: 0.9 }),
    sk('Seedpod', 'tiny, bright seeds', 0.06, { noiseHz: 8000, noiseQ: 1.8 }), sk('Chachacha', 'three quick shakes', 0.06, { bursts: 3, spread: 0.04 }), sk('Bolero', 'slow, soft shake', 0.22, { attack: 0.05, noise: 0.75 }),
    sk('Mambo', 'punchy pair', 0.08, { bursts: 2, spread: 0.03, click: 0.25 }), sk('Guaracha', 'bright, lively', 0.09, { noiseHz: 7000, bursts: 2, spread: 0.045 }), sk('Pachanga', 'loud and wide', 0.12, { noiseQ: 0.8, noise: 1.15 }),
  ]],
  ['Jingle', [
    sk('Tambourine', 'shake with jingles', 0.2, { metal: 0.6, noiseHz: 7000 }), sk('Jingle Ring', 'mostly jingles', 0.25, { metal: 0.9, noise: 0.4 }), sk('Sleigh', 'bright bell shake', 0.3, { metal: 0.7, metalRatio: 1.4, noise: 0.5 }),
    sk('Zill', 'tiny high jingle', 0.12, { metal: 0.6, metalRatio: 1.8, noise: 0.3 }), sk('Timbrel', 'soft jingle ring', 0.3, { metal: 0.4, noise: 0.7 }), sk('Riq', 'quick, crisp jingles', 0.1, { metal: 0.7, click: 0.3 }),
    sk('Pandeiro', 'jingles and a thump', 0.15, { metal: 0.5, click: 0.4, clickHz: 1200 }), sk('Tinsel', 'sparkly and long', 0.4, { metal: 0.5, metalRatio: 1.3, noiseHz: 8500 }), sk('Bell Shake', 'low bells', 0.3, { metal: 0.8, metalRatio: 0.8, noise: 0.4 }),
  ]],
  ['Grain', [
    sk('Rice', 'fine and bright', 0.1, { noiseHz: 8000, noiseQ: 1.6 }), sk('Lentil', 'medium grains', 0.12, { noiseHz: 5500 }), sk('Millet', 'tiny grains, soft', 0.08, { noiseHz: 9000, noise: 0.7 }),
    sk('Quinoa', 'crisp tick', 0.07, { noiseHz: 7500, click: 0.3 }), sk('Barley', 'dark and grainy', 0.14, { noiseHz: 3500, noiseQ: 1.1 }), sk('Couscous', 'smooth wash', 0.2, { noiseType: 'highpass', noiseHz: 5000, noiseQ: 0.6, noise: 0.8 }),
    sk('Poppy', 'very short', 0.04, { noiseHz: 9500, attack: 0.005 }), sk('Sesame', 'two light shakes', 0.06, { bursts: 2, spread: 0.04, noiseHz: 8500 }), sk('Oat', 'soft and round', 0.16, { noiseHz: 4200, noise: 0.85 }),
  ]],
  ['Club Shake', [
    sk('Velvet Rope', 'smooth house shaker', 0.1, { noiseHz: 6500 }), sk('Afterhours', 'long and dark', 0.25, { noiseHz: 4500, noise: 0.85 }), sk('VIP', 'crisp and bright', 0.07, { noiseHz: 8500, click: 0.2 }),
    sk('Cloakroom', 'muffled', 0.12, { noiseType: 'lowpass', noiseHz: 5000, noiseQ: 0.7 }), sk('Lightshow', 'shaker with a sparkle', 0.15, { metal: 0.3, noiseHz: 7500 }), sk('Glowstick', 'quick double', 0.06, { bursts: 2, spread: 0.03, noiseHz: 7000 }),
    sk('Doorman', 'heavy and driven', 0.1, { drive: 0.5, noiseHz: 5000 }), sk('Last Call', 'slow swell', 0.3, { attack: 0.08 }), sk('Encore', 'loud, wide', 0.12, { noiseQ: 0.7, noise: 1.2 }),
  ]],
  ['Tape Shake', [
    sk('Reel', 'warm tape shaker', 0.12, { noiseType: 'lowpass', noiseHz: 6000, noiseQ: 0.7, drive: 0.3 }), sk('Hiss Shake', 'airy, hissy', 0.15, { noiseType: 'highpass', noiseHz: 7000, noiseQ: 0.6 }), sk('Dropout', 'short and dull', 0.06, { noiseHz: 4000, drive: 0.4 }),
    sk('Wow', 'slow and soft', 0.22, { attack: 0.05, noiseHz: 4500, noise: 0.8 }), sk('Flutter', 'three quick shakes', 0.05, { bursts: 3, spread: 0.03, noiseHz: 5500 }), sk('Spool', 'crunchy', 0.1, { drive: 0.6, noiseHz: 5500 }),
    sk('Leader Tape', 'thin and bright', 0.08, { noiseHz: 9000, noiseQ: 2 }), sk('Rewind', 'swelling', 0.25, { attack: 0.1, noiseHz: 6000 }), sk('Erase Head', 'dark, lo-fi', 0.12, { noiseType: 'lowpass', noiseHz: 3500, drive: 0.5 }),
  ]],
  ['Samba Shake', [
    sk('Ganza', 'metal tube shaker', 0.1, { metal: 0.3, noiseHz: 7000, noiseQ: 1.2 }), sk('Caxixi', 'woven basket shaker', 0.09, { noiseHz: 5000, click: 0.3, clickHz: 2000 }), sk('Chocalho', 'big jingle shaker', 0.2, { metal: 0.6, noiseHz: 6500 }),
    sk('Batucada', 'loud and driving', 0.1, { noise: 1.2, drive: 0.3 }), sk('Bossa Shake', 'gentle and soft', 0.14, { noise: 0.7, noiseHz: 5500 }), sk('Frevo', 'fast double', 0.05, { bursts: 2, spread: 0.025, noiseHz: 7500 }),
    sk('Forro', 'bright and snappy', 0.07, { noiseHz: 8000, click: 0.25 }), sk('Maracatu', 'heavy and low', 0.15, { noiseHz: 3800, noiseQ: 0.9, drive: 0.3 }), sk('Carnaval', 'jingles and shake', 0.18, { metal: 0.45, bursts: 2, spread: 0.04 }),
  ]],
  ['Rainmaker', [
    sk('Rainstick', 'long trickle', 0.6, { attack: 0.1, noiseHz: 6000, noise: 0.8 }), sk('Monsoon', 'heavy, long wash', 0.8, { attack: 0.06, noiseQ: 0.7 }), sk('Seashore', 'slow wave', 0.7, { attack: 0.25, noiseHz: 4500 }),
    sk('Hailstones', 'bright scatter', 0.25, { bursts: 4, spread: 0.05, noiseHz: 8500 }), sk('Downpour', 'loud wash', 0.5, { noise: 1.1, noiseQ: 0.6 }), sk('Pebble Beach', 'gritty scatter', 0.2, { bursts: 3, spread: 0.06, noiseHz: 4500 }),
    sk('Sandglass', 'soft trickle', 0.45, { attack: 0.08, noiseHz: 7500, noise: 0.6 }), sk('Waterfall', 'big, dark wash', 0.9, { noiseType: 'lowpass', noiseHz: 5000, noiseQ: 0.6 }), sk('Dunes', 'slow, sandy swell', 0.6, { attack: 0.2, noiseHz: 3500 }),
  ]],
];

const TOM_DEFS: [string, Def[]][] = [
  ['Rack Toms', [
    tm('Rack Tom', 'the original tom', 45, 0.35), tm('High Rack', 'high and short', 52, 0.3, { noise: 0.3, click: 0.2 }), tm('Mid Rack', 'mid tom with a bit of skin', 48, 0.35, { noise: 0.3 }),
    tm('Low Rack', 'low rack tom', 43, 0.4, { noise: 0.25 }), tm('Studio Tom', 'clean, close-miked', 47, 0.35, { startRatio: 1.3, noise: 0.35, click: 0.25 }), tm('Dry Tom', 'short, muffled', 45, 0.18, { startRatio: 1.2, noise: 0.4 }),
    tm('Ringing Tom', 'open, ringing', 48, 0.6, { ring: 0.5 }), tm('Muffled Tom', 'dark and dead', 43, 0.2, { wave: 'triangle', noise: 0.3, noiseHz: 600 }), tm('Stick Tom', 'loud stick attack', 50, 0.3, { click: 0.6 }),
  ]],
  ['Floor Toms', [
    tm('Floor Thunder', 'big, open floor tom', 40, 0.7, { noise: 0.3, ring: 0.2 }), tm('Deep Floor', 'very low, long', 38, 0.8, { startRatio: 1.4 }), tm('Big Floor', 'huge floor tom', 40, 0.6, { noise: 0.4, drive: 0.2 }),
    tm('Low Floor', 'low and round', 41, 0.5), tm('Dead Floor', 'muffled floor tom', 40, 0.25, { startRatio: 1.2, noise: 0.4, noiseHz: 700 }), tm('Boomy Floor', 'boomy and long', 38, 1.0, { sweep: 0.08 }),
    tm('Rumble Floor', 'driven, rumbling', 40, 0.7, { drive: 0.5 }), tm('Gong Drum', 'huge, slow', 36, 1.2, { startRatio: 1.3, ring: 0.3 }), tm('Bass Tom', 'low with a stick', 43, 0.45, { click: 0.4, noise: 0.2 }),
  ]],
  ['Electro Toms', [
    tm('Laser Tom', 'long pitch dive', 48, 0.4, { startRatio: 3, sweep: 0.15 }), tm('Pew', 'fast zap down', 55, 0.25, { startRatio: 4, sweep: 0.06 }), tm('Synth Drop', 'triangle synth tom', 45, 0.45, { wave: 'triangle', startRatio: 2.5, sweep: 0.12 }),
    tm('Bloop', 'short, round blip', 52, 0.15, { startRatio: 1.8, sweep: 0.03 }), tm('Blip Tom', 'tiny high blip', 60, 0.12, { startRatio: 2, sweep: 0.02 }), tm('Rocket', 'slow dive, driven', 45, 0.5, { startRatio: 3.5, sweep: 0.2, drive: 0.4 }),
    tm('Dive Tom', 'deep dive', 40, 0.6, { startRatio: 2.8, sweep: 0.18 }), tm('Space Tom', 'dive with a ring', 50, 0.5, { startRatio: 2.5, sweep: 0.12, ring: 0.3 }), tm('Robo Tom', 'driven triangle', 47, 0.3, { wave: 'triangle', drive: 0.6 }),
  ]],
  ['Tribal', [
    tm('Djun', 'deep rope drum', 38, 0.5, { noise: 0.3, click: 0.3 }), tm('Talking Drum', 'bending pitch', 50, 0.35, { startRatio: 1.35, sweep: 0.12 }), tm('Log Drum', 'woody, hollow', 55, 0.25, { startRatio: 1.1, click: 0.3, ring: 0.3 }),
    tm('Frame Drum', 'thin skin, open', 45, 0.5, { noise: 0.45, noiseHz: 900 }), tm('Hand Tom', 'played with the hand', 48, 0.3, { startRatio: 1.25, noise: 0.35 }), tm('Ceremony', 'big and slow', 40, 0.9, { noise: 0.3, sweep: 0.07 }),
    tm('Bata', 'bright hand drum', 57, 0.2, { click: 0.4, noise: 0.3 }), tm('Udu', 'clay pot, round', 50, 0.4, { startRatio: 1.2, sweep: 0.08, wave: 'triangle' }), tm('Kanjira', 'small frame drum', 59, 0.25, { startRatio: 1.4, noise: 0.4, noiseHz: 2000 }),
  ]],
  ['Concert', [
    tm('Timpano', 'orchestral kettle drum', 40, 1.2, { startRatio: 1.15, ring: 0.35, noise: 0.2 }), tm('Kettle', 'high kettle drum', 45, 1.0, { startRatio: 1.15, ring: 0.3 }), tm('Concert High', 'concert tom, high', 55, 0.5, { noise: 0.25 }),
    tm('Concert Mid', 'concert tom, mid', 50, 0.55, { noise: 0.25 }), tm('Concert Low', 'concert tom, low', 45, 0.6, { noise: 0.25 }), tm('Marching Tom', 'crisp and loud', 52, 0.3, { click: 0.5, noise: 0.35 }),
    tm('Field Drum', 'military field drum', 48, 0.35, { noise: 0.5, noiseHz: 2500 }), tm('Symphony', 'big orchestral hit', 38, 1.4, { ring: 0.3, sweep: 0.08 }), tm('Overture', 'soft and swelling', 43, 0.9, { startRatio: 1.1, noise: 0.15 }),
  ]],
  ['Disco Drops', [
    tm('Disco Tom', 'the falling disco tom', 50, 0.45, { startRatio: 2.2, sweep: 0.15 }), tm('Drop Tom', 'quick falling tom', 52, 0.3, { startRatio: 2, sweep: 0.08 }), tm('Funk Tom', 'tight funk tom', 47, 0.25, { click: 0.4, noise: 0.25 }),
    tm('Boogie', 'falling and ringing', 48, 0.5, { startRatio: 2, sweep: 0.12, ring: 0.25 }), tm('Glide Tom', 'long fall', 45, 0.6, { startRatio: 2.5, sweep: 0.25 }), tm('Slide Down', 'slow slide', 43, 0.7, { startRatio: 1.8, sweep: 0.3 }),
    tm('Roller Disco', 'high fall', 57, 0.35, { startRatio: 2.2, sweep: 0.1 }), tm('Groove Tom', 'round and warm', 45, 0.4, { startRatio: 1.6, sweep: 0.06, noise: 0.2 }), tm('Mirror Tom', 'shiny, ringing', 52, 0.5, { ring: 0.45, startRatio: 1.8 }),
  ]],
  ['Dub Toms', [
    tm('Dub Tom', 'deep and echoey', 43, 0.8, { noise: 0.2 }), tm('Echo Tom', 'long ringing tail', 45, 1.0, { ring: 0.3 }), tm('Rockers', 'punchy reggae tom', 48, 0.35, { click: 0.4 }),
    tm('Skank Tom', 'short off-beat tom', 52, 0.2, { startRatio: 1.3, noise: 0.3 }), tm('Roots Tom', 'warm and round', 45, 0.5, { wave: 'triangle' }), tm('Dread Tom', 'low and driven', 40, 0.6, { drive: 0.4 }),
    tm('Sound Clash', 'loud, distorted', 47, 0.4, { drive: 0.8, click: 0.3 }, 0.7), tm('Yard Tom', 'dry and woody', 50, 0.25, { startRatio: 1.15, click: 0.35 }), tm('Version', 'drop with a long tail', 43, 0.9, { startRatio: 2, sweep: 0.1 }),
  ]],
  ['Taiko', [
    tm('Taiko', 'big Japanese drum', 38, 1.0, { noise: 0.4, click: 0.3 }), tm('Odaiko', 'giant, very low', 33, 1.4, { noise: 0.35, sweep: 0.08 }), tm('Shime', 'small, tight, high', 60, 0.2, { click: 0.5, noise: 0.3 }),
    tm('Okedo', 'barrel drum, mid', 45, 0.5, { noise: 0.4 }), tm('Hira', 'flat drum, open', 48, 0.6, { noise: 0.3, ring: 0.2 }), tm('Matsuri', 'festival drum, bright', 52, 0.35, { click: 0.4, noise: 0.35 }),
    tm('Kumi', 'ensemble hit', 40, 0.8, { noise: 0.45, drive: 0.2 }), tm('Thunder Drum', 'huge and driven', 36, 1.2, { drive: 0.4, noise: 0.3 }), tm('Temple', 'deep, ringing', 38, 1.3, { ring: 0.35 }),
  ]],
];

const BASS808_DEFS: [string, Def[]][] = [
  ['Trap Bass', [
    bs('Original 808', 'the original 808', 33, 1.1), bs('Big Trap', 'huge, long boom', 31, 1.6), bs('Trap Sub', 'pure deep sub', 28, 1.4, { startRatio: 1.5 }),
    bs('Trap Glide', 'slides down into the note', 33, 1.2, { startRatio: 3, sweep: 0.15 }), bs('Trap Knock', 'knock on top', 31, 1.0, { knock: 0.5, click: 0.2 }), bs('Trap Long', 'very long tail', 29, 2.0),
    bs('Trap Short', 'short and tight', 33, 0.5, { click: 0.2 }), bs('Trap Dirty', 'gritty, driven', 31, 1.2, { drive: 0.7 }, 0.7), bs('Trap Smooth', 'soft, round attack', 33, 1.2, { startRatio: 1.3, sweep: 0.06 }),
  ]],
  ['Drill Bass', [
    bs('Drill Slide', 'long slide down', 34, 1.2, { startRatio: 4, sweep: 0.2 }), bs('Drill Sub', 'deep drill sub', 29, 1.3), bs('Drill Long', 'long and steady', 31, 1.8, { startRatio: 1.6 }),
    bs('Drill Punch', 'punchy attack', 33, 0.9, { click: 0.4, knock: 0.3 }), bs('Drill Grit', 'driven drill 808', 31, 1.1, { drive: 0.8 }, 0.7), bs('Drill Bounce', 'quick slide, short', 36, 0.7, { startRatio: 2.5, sweep: 0.08 }),
    bs('Drill Low', 'low E drill bass', 28, 1.5), bs('Drill High', 'higher, cutting', 38, 1.0, { drive: 0.3 }), bs('Drill Glide', 'slow glide', 33, 1.4, { startRatio: 3, sweep: 0.3 }),
  ]],
  ['Deep Sub', [
    bs('Sub Ocean', 'deep, smooth sub', 28, 1.6, { startRatio: 1.2, sweep: 0.03 }), bs('Sub Cave', 'dark and long', 29, 2.0, { startRatio: 1.3 }), bs('Sub Earth', 'felt, not heard', 28, 1.4, { startRatio: 1.1 }),
    bs('Sub Cloud', 'soft attack sub', 31, 1.5, { startRatio: 1.2, sweep: 0.08 }), bs('Sub Pressure', 'steady pressure', 29, 1.8), bs('Sub Basement', 'low and dark', 28, 1.2, { wave: 'triangle', startRatio: 1.4 }),
    bs('Sub Velvet', 'warm triangle sub', 31, 1.4, { wave: 'triangle', startRatio: 1.3 }), bs('Sub Abyss', 'longest, deepest', 28, 2.4, { startRatio: 1.2 }), bs('Sub Hum', 'short sub hum', 33, 0.8, { startRatio: 1.1 }),
  ]],
  ['Fuzz Bass', [
    bs('Fuzz Tone', 'fuzzed 808', 33, 1.0, { drive: 0.8 }, 0.7), bs('Overdrive 808', 'overdriven and loud', 31, 1.2, { drive: 1 }, 0.65), bs('Clipped', 'hard-clipped', 33, 0.9, { drive: 1, click: 0.2 }, 0.65),
    bs('Crushed', 'triangle, crushed', 31, 1.0, { wave: 'triangle', drive: 0.9 }, 0.65), bs('Blown', 'blown-out speaker', 29, 1.3, { drive: 1, knock: 0.3 }, 0.6), bs('Saturated', 'warm saturation', 33, 1.2, { drive: 0.5 }),
    bs('Burnt Sub', 'low and burnt', 28, 1.4, { drive: 0.7 }, 0.7), bs('Distortion', 'distorted slide', 33, 1.1, { drive: 0.9, startRatio: 3, sweep: 0.12 }, 0.65), bs('Torn', 'ripped and short', 36, 0.6, { drive: 1, click: 0.3 }, 0.65),
  ]],
  ['Punch Bass', [
    bs('Punch Short', 'short punchy bass', 33, 0.45, { click: 0.4 }), bs('Thump Bass', 'thumping low bass', 31, 0.6, { knock: 0.3 }), bs('Knock Bass', 'knock on top', 33, 0.7, { knock: 0.6 }),
    bs('Snap Bass', 'snappy attack', 36, 0.5, { click: 0.6, clickHz: 4000 }), bs('Pluck Boom', 'plucked and short', 38, 0.35, { startRatio: 3, sweep: 0.02 }), bs('Stab Bass', 'driven stab', 34, 0.4, { drive: 0.5, click: 0.3 }),
    bs('Jab', 'tiny, quick', 36, 0.25, { click: 0.5 }), bs('Hook', 'quick slide in', 33, 0.6, { startRatio: 3, sweep: 0.05, click: 0.3 }), bs('Uppercut', 'big punch, driven', 31, 0.8, { drive: 0.6, knock: 0.4 }, 0.7),
  ]],
  ['Phonk', [
    bs('Phonk Sub', 'dark, distorted phonk bass', 31, 1.3, { drive: 0.7 }, 0.7), bs('Memphis', 'gritty, lo-fi', 33, 1.1, { wave: 'triangle', drive: 0.6 }, 0.7), bs('Drift', 'long slide, driven', 31, 1.5, { startRatio: 3, sweep: 0.25, drive: 0.5 }, 0.7),
    bs('Cassette 808', 'warm tape 808', 33, 1.0, { wave: 'triangle', drive: 0.3 }), bs('Haunted', 'dark and long', 28, 1.8, { drive: 0.4 }), bs('Nightcall', 'deep with a knock', 29, 1.4, { knock: 0.4, drive: 0.3 }),
    bs('Tape Sub', 'soft tape sub', 31, 1.2, { wave: 'triangle', startRatio: 1.4 }), bs('Chopped Sub', 'short, chopped', 33, 0.4, { drive: 0.5 }), bs('Slowed', 'very long, slow drop', 29, 2.2, { startRatio: 2, sweep: 0.2 }),
  ]],
  ['Jersey', [
    bs('Jersey Sub', 'bouncy club sub', 33, 0.7), bs('Jersey Bounce', 'short and bouncy', 36, 0.4, { click: 0.3 }), bs('Jersey Short', 'very short', 34, 0.3, { click: 0.4 }),
    bs('Jersey Long', 'long club 808', 31, 1.2), bs('Jersey Grit', 'driven club bass', 33, 0.7, { drive: 0.6 }, 0.7), bs('Jersey Glide', 'quick glide', 33, 0.8, { startRatio: 2.5, sweep: 0.1 }),
    bs('Jersey Punch', 'punch and knock', 34, 0.5, { knock: 0.4, click: 0.3 }), bs('Jersey Deep', 'deep club sub', 29, 1.0), bs('Jersey High', 'higher, cutting', 38, 0.6, { drive: 0.3 }),
  ]],
  ['Slide Bass', [
    bs('Long Slide', 'slow slide into the note', 33, 1.4, { startRatio: 3, sweep: 0.35 }), bs('Short Slide', 'quick slide', 33, 0.7, { startRatio: 2.5, sweep: 0.08 }), bs('Deep Slide', 'slide into low E', 28, 1.6, { startRatio: 3, sweep: 0.3 }),
    bs('Fast Slide', 'very fast drop', 31, 1.0, { startRatio: 4, sweep: 0.05 }), bs('Dive', 'big dive', 29, 1.4, { startRatio: 5, sweep: 0.3 }), bs('Swoop', 'smooth swoop', 33, 1.2, { startRatio: 2, sweep: 0.2 }),
    bs('Glide Down', 'glide, slightly driven', 31, 1.3, { startRatio: 3, sweep: 0.25, drive: 0.3 }), bs('Plunge', 'steep plunge', 34, 1.0, { startRatio: 6, sweep: 0.15 }), bs('Freefall', 'long freefall', 29, 2.0, { startRatio: 4, sweep: 0.35 }),
  ]],
];

// ---- Retro (60s rhythm boxes, 70s disco, early digital, 8-bit consoles) and Reggae (one drop, rockers,
// steppers, dub, ska, rocksteady) on every instrument. Synthesized, original names, no brands.
const RETRO_REGGAE: Record<'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'shaker' | 'tom' | 'bass808', [string, Def[]][]> = {
  kick: [
    ['Retro', [
      k('Rhythm Ace', '60s organ-top rhythm box thump', 33, 0.25, 0.85, { startRatio: 1.6, sweep: 0.02, click: 0, wave: 'sine' }),
      k('Bossa Box', 'soft preset-rhythm kick', 31, 0.3, 0.8, { startRatio: 1.4, sweep: 0.02, click: 0.05 }),
      k('Disco Box', '70s disco machine kick', 33, 0.4, 0.8, { startRatio: 2.5, sweep: 0.05, click: 0.3 }),
      k('Bit Kick', '8-bit console kick', 36, 0.15, 0.7, { wave: 'triangle', startRatio: 4, sweep: 0.03, click: 0 }),
      k('Chip Thud', 'console triangle thud', 31, 0.22, 0.75, { wave: 'triangle', startRatio: 2, sweep: 0.02, click: 0.1 }),
      k('Early Digital', 'first sampled-machine kick, grainy', 33, 0.35, 0.8, { startRatio: 3, sweep: 0.04, click: 0.4, drive: 0.25 }),
      k('Coin-Op Boom', 'arcade cabinet boom', 29, 0.4, 0.75, { wave: 'triangle', startRatio: 5, sweep: 0.08, drive: 0.3 }),
      k('Home Organ', 'home-organ preset kick', 34, 0.18, 0.8, { startRatio: 1.3, sweep: 0.015, click: 0.08 }),
      k('Tape Loop', 'warm, saturated tape kick', 31, 0.38, 0.8, { startRatio: 2.2, sweep: 0.05, click: 0.15, drive: 0.4 }),
    ]],
    ['Reggae', [
      k('One Drop', 'the one-drop kick on beat three', 31, 0.5, 0.85, { startRatio: 2, sweep: 0.05, click: 0.1 }),
      k('Rockers Kick', 'round rockers kick', 33, 0.4, 0.85, { startRatio: 2.4, sweep: 0.05, click: 0.2 }),
      k('Steppers', 'four-on-the-floor steppers kick', 33, 0.35, 0.85, { startRatio: 2.8, sweep: 0.045, click: 0.3 }),
      k('Dub Boom', 'deep, long dub kick', 28, 0.8, 0.85, { startRatio: 2, sweep: 0.07, click: 0.05 }),
      k('Rocksteady', 'soft, woolly 60s kick', 34, 0.25, 0.8, { startRatio: 1.5, sweep: 0.02, click: 0.15, wave: 'triangle' }),
      k('Ska Beat', 'tight ska kick', 36, 0.18, 0.85, { startRatio: 2, sweep: 0.025, click: 0.35 }),
      k('Speaker Stack', 'huge, driven sound-system kick', 29, 0.6, 0.75, { startRatio: 2.5, sweep: 0.06, drive: 0.4 }),
      k('Lovers Rock', 'soft and warm', 31, 0.4, 0.8, { startRatio: 1.6, sweep: 0.04, click: 0.05 }),
      k('Yard Kick', 'dry dancehall-era kick', 33, 0.22, 0.85, { startRatio: 3, sweep: 0.03, click: 0.4 }),
    ]],
  ],
  snare: [
    ['Retro', [
      sn('Brush Box', 'rhythm-box brush snare', 55, 0.15, 0.7, { body: 0.2, noiseHz: 3500, noise: 0.6 }),
      sn('Waltz Box', 'polite preset-rhythm snare', 57, 0.12, 0.75, { body: 0.35, noiseHz: 2500, noise: 0.55 }),
      sn('Disco Snare', '70s disco machine snare', 55, 0.2, 0.8, { body: 0.5, noiseHz: 2000, noise: 0.75 }),
      sn('Bit Snare', '8-bit noise-channel snare', 57, 0.1, 0.7, { body: 0.3, noiseType: 'bandpass', noiseHz: 5000, noiseQ: 1.5, noise: 0.9 }),
      sn('Chip Crack', 'console crack', 59, 0.08, 0.75, { body: 0.4, noiseHz: 4000, click: 0.5 }),
      sn('Early Sampler', 'grainy early-digital snare', 54, 0.22, 0.8, { body: 0.6, noiseHz: 1800, drive: 0.35 }),
      sn('Arcade Hit', 'arcade cabinet snare', 52, 0.18, 0.75, { wave: 'sine', body: 0.6, noiseType: 'bandpass', noiseHz: 3000, drive: 0.4 }),
      sn('Organ Top', 'home-organ preset snare', 57, 0.1, 0.75, { body: 0.25, noiseHz: 3000, noise: 0.5 }),
      sn('Reel Snare', 'warm tape snare', 54, 0.24, 0.8, { body: 0.6, noiseType: 'lowpass', noiseHz: 5000, drive: 0.3 }),
    ]],
    ['Reggae', [
      sn('Cross Stick', 'one-drop rim click', 59, 0.08, 0.85, { body: 0.6, bodyDecay: 0.04, noise: 0.15, click: 0.7, clickHz: 2500 }),
      sn('Timbale Crack', 'high, tight rockers crack', 59, 0.15, 0.85, { body: 0.8, ring: 0.3, noiseHz: 3000, noise: 0.45 }),
      sn('Dub Snare', 'snare made for the echo', 55, 0.3, 0.8, { body: 0.6, noiseHz: 1800, noise: 0.7 }),
      sn('Steppers Snare', 'tight steppers snare', 57, 0.14, 0.85, { body: 0.55, noiseHz: 2500, click: 0.3 }),
      sn('Rimsteady', 'rocksteady rim and wires', 57, 0.18, 0.8, { body: 0.5, click: 0.5, clickHz: 3000, noise: 0.5 }),
      sn('Ska Shot', 'bright ska backbeat', 59, 0.12, 0.85, { body: 0.5, noiseHz: 3500, noise: 0.7, click: 0.3 }),
      sn('Flying Cymbal', 'snare with an open wash', 55, 0.35, 0.75, { body: 0.4, noiseType: 'highpass', noiseHz: 5000, noise: 0.8 }),
      sn('Lovers Snare', 'soft and round', 54, 0.2, 0.75, { body: 0.6, noise: 0.45, noiseHz: 1500 }),
      sn('Bunker Snare', 'driven dub crack', 55, 0.22, 0.75, { body: 0.6, drive: 0.5, click: 0.3 }),
    ]],
  ],
  clap: [
    ['Retro', [
      cl('Hand Jive', '60s hand-jive clap', 0.15, { bursts: 2, spread: 0.015 }), cl('Disco Hands', '70s disco machine clap', 0.25, { bursts: 4, spread: 0.01 }),
      cl('Bit Clap', '8-bit noise clap', 0.1, { bursts: 2, spread: 0.02, noiseHz: 2500, noiseQ: 1.5 }), cl('Early Clap', 'grainy early-digital clap', 0.2, { drive: 0.4 }),
      cl('Arcade Clap', 'arcade cabinet clap', 0.15, { bursts: 3, spread: 0.008, drive: 0.5 }), cl('Organ Clap', 'home-organ preset clap', 0.12, { bursts: 2, spread: 0.012, noiseHz: 1500 }),
      cl('Reel Hands', 'warm tape clap', 0.22, { noiseType: 'lowpass', noiseHz: 3000, drive: 0.3 }), cl('Party Box', 'big 70s party clap', 0.3, { bursts: 5, spread: 0.012 }),
      cl('Chip Smack', 'console smack', 0.08, { bursts: 1, noiseHz: 3000, click: 0.4 }),
    ]],
    ['Reggae', [
      cl('Skank Clap', 'offbeat skank clap', 0.12, { bursts: 2, spread: 0.012 }), cl('Dub Clap', 'clap for the echo', 0.3, { noiseHz: 1000 }),
      cl('Yard Hands', 'dancehall yard clap', 0.15, { bursts: 3, spread: 0.009, click: 0.3 }), cl('Nyah Clap', 'hand-drum circle clap', 0.2, { bursts: 4, spread: 0.02, noiseHz: 900 }),
      cl('Rockers Clap', 'tight rockers clap', 0.14, { bursts: 3, spread: 0.01 }), cl('Ska Clap', 'bright ska clap', 0.1, { noiseHz: 1800, bursts: 2, spread: 0.01 }),
      cl('Session Hands', 'rocksteady studio claps', 0.2, { bursts: 4, spread: 0.015 }), cl('Lovers Clap', 'soft lovers-rock clap', 0.18, { noiseType: 'lowpass', noiseHz: 2200 }),
      cl('Sound Clash Clap', 'loud driven clap', 0.2, { drive: 0.6 }),
    ]],
  ],
  hat: [
    ['Retro', [
      hh('Box Tick', 'rhythm-box hat tick', 0.04, { noiseHz: 8000 }), hh('Disco Chick', '70s disco machine hat', 0.06, { metal: 0.4 }),
      hh('Bit Hat', '8-bit noise hat', 0.03, { noiseType: 'bandpass', noiseHz: 9000, noiseQ: 2 }), hh('Early Hat', 'grainy early-digital hat', 0.05, { drive: 0.4, metal: 0.3 }),
      hh('Arcade Hat', 'arcade cabinet hat', 0.04, { metal: 0.6, metalRatio: 1.3 }), hh('Organ Hat', 'home-organ preset hat', 0.05, { noiseHz: 6000, noise: 0.7 }),
      hh('Reel Hat', 'warm tape hat', 0.05, { noiseType: 'bandpass', noiseHz: 7000, drive: 0.3 }), hh('Chip Tick', 'console tick', 0.02, { click: 0.5 }),
      hh('Bossa Tick', 'soft preset-rhythm hat', 0.05, { noise: 0.6, noiseHz: 9000 }),
    ]],
    ['Reggae', [
      hh('Steppers Hat', 'driving steppers 16ths', 0.04, { noiseHz: 8000, click: 0.2 }), hh('Skank Hat', 'offbeat skank hat', 0.05, { metal: 0.3 }),
      hh('One Drop Hat', 'loose one-drop hat', 0.07, { noise: 0.8 }), hh('Dub Hat', 'dark hat for the echo', 0.06, { noiseType: 'bandpass', noiseHz: 6000 }),
      hh('Rockers Hat', 'tight rockers hat', 0.035, { metal: 0.4 }), hh('Ska Hat', 'bright ska hat', 0.04, { noiseHz: 9500 }),
      hh('Rocksteady Hat', 'soft 60s hat', 0.05, { noise: 0.6, metal: 0.2 }), hh('Lovers Hat', 'soft lovers-rock hat', 0.06, { noise: 0.55, noiseHz: 7000 }),
      hh('Sound System Hat', 'driven hat', 0.045, { drive: 0.5 }),
    ]],
  ],
  openhat: [
    ['Retro', [
      oh('Box Hiss', 'rhythm-box open hat', 0.3, { noiseHz: 7000 }), oh('Disco Lift', '70s disco open hat', 0.4, { metal: 0.5 }),
      oh('Bit Wash', '8-bit noise wash', 0.25, { noiseType: 'bandpass', noiseHz: 8000, noiseQ: 1.5 }), oh('Early Open', 'grainy early-digital open', 0.35, { drive: 0.4, metal: 0.3 }),
      oh('Arcade Open', 'arcade cabinet open hat', 0.3, { metal: 0.6, metalRatio: 1.3 }), oh('Organ Open', 'home-organ preset open hat', 0.3, { noise: 0.7, noiseHz: 6000 }),
      oh('Reel Open', 'warm tape open hat', 0.35, { noiseType: 'bandpass', noiseHz: 6500, drive: 0.3 }), oh('Chip Sizzle', 'console sizzle', 0.2, { click: 0.4, noiseHz: 9000 }),
      oh('Bossa Air', 'soft preset-rhythm open hat', 0.3, { noise: 0.6 }),
    ]],
    ['Reggae', [
      oh('Flying Hat', 'the flying cymbal of rockers', 0.45, { metal: 0.4, noiseHz: 7000 }), oh('Skank Open', 'offbeat open hat', 0.25, { metal: 0.3 }),
      oh('Dub Wash', 'dark wash for the echo', 0.6, { noiseType: 'bandpass', noiseHz: 5500 }), oh('Steppers Open', 'steppers lift', 0.3, { click: 0.2 }),
      oh('One Drop Open', 'loose one-drop open hat', 0.4, { noise: 0.8 }), oh('Ska Open', 'bright ska open hat', 0.3, { noiseHz: 9000 }),
      oh('Rocksteady Open', 'soft 60s open hat', 0.35, { noise: 0.6, metal: 0.2 }), oh('Lovers Open', 'soft lovers-rock open', 0.4, { noise: 0.55, noiseHz: 6500 }),
      oh('Sound System Open', 'driven open hat', 0.35, { drive: 0.5 }),
    ]],
  ],
  shaker: [
    ['Retro', [
      sk('Box Shaker', 'rhythm-box maraca', 0.06, { noiseHz: 7500 }), sk('Disco Shake', '70s disco shaker', 0.1, { bursts: 2, spread: 0.03 }),
      sk('Bit Shake', '8-bit noise shake', 0.05, { noiseHz: 9000, noiseQ: 2 }), sk('Early Shake', 'grainy early-digital shaker', 0.08, { drive: 0.4 }),
      sk('Arcade Shake', 'arcade cabinet shaker', 0.07, { metal: 0.3, drive: 0.3 }), sk('Organ Maraca', 'home-organ preset maraca', 0.06, { noise: 0.7, noiseHz: 6000 }),
      sk('Reel Shake', 'warm tape shaker', 0.1, { noiseType: 'lowpass', noiseHz: 5500, drive: 0.3 }), sk('Chip Rattle', 'console rattle', 0.05, { bursts: 3, spread: 0.02 }),
      sk('Bossa Maraca', 'soft preset-rhythm maraca', 0.08, { noise: 0.6 }),
    ]],
    ['Reggae', [
      sk('Nyah Shaker', 'Nyabinghi gourd shaker', 0.12, { noiseHz: 4500, noiseQ: 1.1 }), sk('Skank Shake', 'offbeat shake', 0.08, { bursts: 2, spread: 0.03 }),
      sk('Dub Shake', 'shaker for the echo', 0.15, { noiseHz: 5000 }), sk('Steppers Shake', 'driving 16th shaker', 0.05, { noiseHz: 7500, click: 0.2 }),
      sk('Rockers Shake', 'tight rockers shaker', 0.06, { noiseHz: 6500 }), sk('Ska Shake', 'bright ska shaker', 0.06, { noiseHz: 8500 }),
      sk('Rocksteady Shake', 'soft 60s shaker', 0.1, { noise: 0.6 }), sk('Lovers Shake', 'soft lovers-rock shaker', 0.12, { noise: 0.55, attack: 0.02 }),
      sk('Hill Shaker', 'tambourine-shaker for the hills', 0.15, { metal: 0.4 }),
    ]],
  ],
  tom: [
    ['Retro', [
      tm('Box Tom', 'rhythm-box tom', 48, 0.2, { startRatio: 1.2, sweep: 0.02 }), tm('Disco Syndrum', '70s falling synth tom', 50, 0.5, { startRatio: 2.5, sweep: 0.2 }),
      tm('Bit Tom', '8-bit triangle tom', 52, 0.15, { wave: 'triangle', startRatio: 2, sweep: 0.03 }), tm('Early Tom', 'grainy early-digital tom', 45, 0.35, { drive: 0.4, noise: 0.3 }),
      tm('Arcade Tom', 'arcade cabinet zap', 55, 0.25, { wave: 'triangle', startRatio: 3, sweep: 0.06 }), tm('Organ Tom', 'home-organ preset tom', 48, 0.18, { startRatio: 1.15 }),
      tm('Reel Tom', 'warm tape tom', 45, 0.4, { drive: 0.3, noise: 0.25 }), tm('Bongo Box', 'rhythm-box bongo', 57, 0.12, { startRatio: 1.2, sweep: 0.015 }),
      tm('Conga Box', 'rhythm-box conga', 50, 0.2, { startRatio: 1.25, sweep: 0.02 }),
    ]],
    ['Reggae', [
      tm('Repeater', 'small high Nyabinghi drum', 57, 0.2, { startRatio: 1.2, noise: 0.35, noiseHz: 1500 }), tm('Funde', 'middle Nyabinghi drum', 50, 0.35, { startRatio: 1.2, noise: 0.3 }),
      tm('Bass Akete', 'big Nyabinghi bass drum', 40, 0.8, { noise: 0.3, sweep: 0.06 }), tm('Rockers Roll', 'tight rockers fill tom', 52, 0.25, { click: 0.4 }),
      tm('Dub Drop', 'falling dub tom', 48, 0.6, { startRatio: 2.2, sweep: 0.15 }), tm('Syndrum Siren', 'long dub syndrum dive', 52, 0.8, { startRatio: 3, sweep: 0.35 }),
      tm('Timbale Roll', 'high timbale fill', 59, 0.25, { ring: 0.4, click: 0.3 }), tm('Steppers Tom', 'punchy mid tom', 45, 0.3, { click: 0.35 }),
      tm('Hills Drum', 'deep, ringing hand drum', 43, 0.6, { noise: 0.4, ring: 0.2 }),
    ]],
  ],
  bass808: [
    ['Retro', [
      bs('Box Bass', 'rhythm-box bass drum boom', 33, 0.6, { startRatio: 1.3, sweep: 0.02 }), bs('Disco Boom', '70s disco synth boom', 31, 0.9, { startRatio: 2.5, sweep: 0.12 }),
      bs('Bit Bass', '8-bit triangle bass', 33, 0.7, { wave: 'triangle', startRatio: 1.2 }), bs('Early Boom', 'grainy early-digital boom', 31, 0.9, { drive: 0.5 }, 0.7),
      bs('Arcade Bass', 'arcade cabinet bass', 29, 0.8, { wave: 'triangle', startRatio: 3, sweep: 0.08, drive: 0.4 }, 0.7), bs('Organ Pedal', 'home-organ pedal bass', 28, 0.9, { startRatio: 1.1 }),
      bs('Reel Boom', 'warm tape boom', 31, 1.0, { drive: 0.3 }), bs('Chip Drop', 'console drop', 36, 0.5, { wave: 'triangle', startRatio: 4, sweep: 0.06 }),
      bs('Bossa Bass', 'soft preset-rhythm bass', 33, 0.5, { startRatio: 1.2 }),
    ]],
    ['Reggae', [
      bs('Dub Sub', 'deep dub sub', 28, 1.4, { startRatio: 1.2 }), bs('Steppers Sub', 'steppers sub boom', 31, 0.9, { click: 0.2 }),
      bs('One Drop Bass', 'round bass on the drop', 33, 0.8, { startRatio: 1.4, sweep: 0.05 }), bs('Siren Sub', 'dub siren dive', 31, 1.5, { startRatio: 4, sweep: 0.3 }),
      bs('Sound System Sub', 'huge driven sub', 29, 1.2, { drive: 0.5 }, 0.7), bs('Rockers Sub', 'punchy rockers bass', 33, 0.6, { knock: 0.4 }),
      bs('Digital Riddim', 'early digital dancehall bass', 34, 0.7, { wave: 'triangle', startRatio: 1.5 }), bs('Lovers Sub', 'soft lovers-rock bass', 31, 1.0, { startRatio: 1.3, sweep: 0.06 }),
      bs('Dancehall Boom', 'dancehall 808 with knock', 31, 1.1, { knock: 0.5, click: 0.2 }),
    ]],
  ],
};

export type SoundFamily = 'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'shaker' | 'tom' | 'bass808';
type Category = { name: string; sounds: PadSound[] };

// ---- names: every instrument has its own category names and sound names (never the kick's).
// Old snare names (released briefly) still resolve, so pads saved with them keep their highlight.
type Names = { cats: string[]; sounds: Record<string, string> };
const NAMES: Partial<Record<string, Names>> = {
  snare: { cats: ['Studio', 'Machine', 'Concrete', 'Club', 'Street'], sounds: {
    Classic: 'Session', Crisp: 'Glass', Fat: 'Barrel', Tight: 'Pinch', Snappy: 'Whip', Rimmy: 'Rimshot', Acoustic: 'Maple', Brushed: 'Velvet', Ringy: 'Ringer',
    '808 Snare': 'Transistor', '808 Snap': 'Spark', '808 Long': 'Hiss Tail', '808 Low': 'Low Wire', '808 Clap': 'Clapper', '808 Dirty': 'Grit', '808 Tight': 'Pocket', '808 Rim': 'Rimclick', '808 Soft': 'Hush',
    Techno: 'Piston', Industrial: 'Foundry', 'Noise Burst': 'Static', Metallic: 'Anvil', Gated: 'Shutter', 'Rave Clap': 'Strobe', Distorted: 'Fuzz', 'Minimal Rim': 'Tick Rim', Berlin: 'Tunnel',
    House: 'Pressure', 'Deep House': 'Midnight', Garage: 'Two-Step', Disco: 'Mirrorball', 'Tech House': 'Chrome', Chicago: 'Jack Box', Soulful: 'Gospel', Jackin: 'Bounce', Afro: 'Talking Wood',
    'Boom Bap': 'Crate', 'Lo-fi': 'Cassette', Dusty: 'Attic', 'Trap Snare': 'Flex', Drill: 'Edge', 'West Coast': 'Lowrider', Vinyl: 'Crackle', Crack: 'Stick', 'Jazz Brush': 'Smoke Brush',
  } },
  clap: { cats: ['Hands', 'Machine Hands', 'Rave', 'Groove', 'Block Party'], sounds: {
    Classic: 'Palms', Tight: 'Duo', Big: 'Crowd', Bright: 'Glint', Dark: 'Felt', Wide: 'Spread', Snap: 'Smack', Room: 'Hall', Single: 'Solo',
    '808 Clap': 'Rhythm Box', '808 Long': 'Echo Box', '808 Short': 'Blip', '808 Bright': 'Glow Box', '808 Low': 'Bass Hands', '808 Dirty': 'Fuzz Box', '808 Wide': 'Stereo', '808 Tight': 'Click Pair', '808 Snap': 'Snapback',
    Techno: 'Hammer', Industrial: 'Smelter', 'Metal Clap': 'Tin', Gated: 'Chopper', Noisy: 'Hiss Hands', Distant: 'Far Field', Rave: 'Mob', Minimal: 'Speck', Warehouse: 'Hangar',
    House: 'Floor', Deep: 'Basement', Garage: 'Skip', Disco: 'Glitterball', 'Tech House': 'Tick Clap', Chicago: 'Lakeside', Soulful: 'Choir Hands', Jackin: 'Jack', Afro: 'Sunrise',
    'Boom Bap': 'Stoop', 'Lo-fi': 'Tape Hands', Dusty: 'Cellar', 'Trap Clap': 'Stack', Drill: 'Blade', 'West Coast': 'Boulevard', Vinyl: 'Groove Wax', 'Finger Snap': 'Finger Snap', Layered: 'Pile Up',
  } },
  hat: { cats: ['Crisp', 'Circuit', 'Steel', 'Swing', 'Cypher'], sounds: {
    Classic: 'Chick', Tight: 'Pin', Crisp: 'Frost', Soft: 'Feather', Metallic: 'Tin Lid', Dark: 'Shadow', Ticky: 'Tick', Loose: 'Half Open', Acoustic: 'Brass Pedal',
    '808 Hat': 'Chip Hat', '808 Tight': 'Micro', '808 Long': 'Long Chip', '808 Bright': 'Laser', '808 Dark': 'Copper', '808 Dirty': 'Burnt', '808 Soft': 'Whisper', '808 Tick': 'Pulse', '808 Pure': 'Square Bell',
    Techno: 'Rivet', Industrial: 'Grinder', Noise: 'Snow', Sharp: 'Needle', Metal: 'Chain', Glitch: 'Bit', Gated: 'Clamp', Minimal: 'Dot', Rolling: 'Conveyor',
    House: 'Tsik', Deep: 'Mist', Garage: 'Skipper', Disco: 'Sequin', Shuffle: 'Shuffle', Chicago: 'Station', Soulful: 'Breeze', Jackin: 'Flicker', Afro: 'Bead',
    'Boom Bap': 'Corner', 'Lo-fi': 'Walkman', Dusty: 'Sawdust', 'Trap Hat': 'Roller', Drill: 'Razor', 'West Coast': 'Palm Tree', Vinyl: 'Needle Drop', Roll: 'Stutter', Crunchy: 'Gravel',
  } },
  openhat: { cats: ['Air', 'Analog', 'Wash', 'Offbeat', 'Boombox'], sounds: {
    Classic: 'Breath', Short: 'Gasp', Long: 'Exhale', Bright: 'Halo', Soft: 'Sigh', Metallic: 'Chime', Dark: 'Dusk', Sizzle: 'Fizz', Acoustic: 'Bronze',
    '808 Open': 'Vapor', '808 Long': 'Long Vapor', '808 Short': 'Puff', '808 Bright': 'Prism', '808 Dark': 'Smoke', '808 Dirty': 'Scorch', '808 Soft': 'Haze', '808 Pure': 'Bell Tree', '808 Wash': 'Fog',
    Techno: 'Steam', Industrial: 'Boiler', Noise: 'Surf', Metal: 'Clang', Ride: 'Ride Out', Gated: 'Valve', Wash: 'Tide', Sharp: 'Hiss', Rolling: 'Spin',
    House: 'Tss', Deep: 'Lagoon', Garage: 'Lift', Disco: 'Spotlight', Offbeat: 'Upbeat', Chicago: 'Southside', Soulful: 'Velvet Air', Jackin: 'Hop', Afro: 'Savanna',
    'Boom Bap': 'Block', 'Lo-fi': 'Radio', Dusty: 'Attic Air', 'Trap Open': 'Spray', Drill: 'Shard', 'West Coast': 'Cruise', Vinyl: 'Wax', Splash: 'Splash', Crunchy: 'Shatter',
  } },
};
const LEGACY: Partial<Record<string, Record<string, string>>> = { snare: NAMES.snare!.sounds }; // old snare preset → new name

const build = (family: string, defs: [string, Def[]][]): Category[] => {
  const n = NAMES[family];
  return defs.map(([cat, d], ci) => ({
    name: n?.cats[ci] ?? cat,
    sounds: d.map((x) => { const name = n?.sounds[x.name] ?? x.name; return { ...x, name, key: name }; }),
  }));
};

/** “Recorded”: real drums from a CC0 library (see SOUNDS.md). Pitched ones were retuned onto their 432 note. */
export const RECORDED_CATEGORY = 'Recorded';
/** “Lo-fi”: those recordings through an old-sampler treatment (slowed by whole semitones, crushed, dulled); pitched ones stay on 432. */
export const LOFI_DRUM_CATEGORY = 'Lo-fi';
const recordedCategory = (family: SoundFamily, name = RECORDED_CATEGORY, table: Record<string, RecordedSound[]> = RECORDED): Category => {
  const pitched = family === 'kick' || family === 'tom' || family === 'bass808';
  return { name, sounds: (table[family] ?? []).map((r) => {
    const rootNote = r.rootNote ?? FAMILY_ROOT[family];
    const gain = 0.8, decay = r.duration;
    const pad: Partial<DrumPad> = { voice: 'sample', pitched, rootNote, tuneCents: 0, gain, decay, assetId: r.id, sourceTuning: '432' };
    return { key: r.name, name: r.name, desc: r.desc, voice: 'sample', rootNote, decay, gain, pad, file: r.file };
  }) };
};
const FAMILY_ROOT: Record<SoundFamily, number> = { kick: 31, snare: 54, clap: 39, hat: 42, openhat: 46, shaker: 70, tom: 45, bass808: 33 };

export const LIBRARIES: Record<SoundFamily, { label: string; categories: Category[]; sounds: PadSound[] }> = {
  kick: { label: 'Kick', categories: build('kick', [...KICK_DEFS, ...RETRO_REGGAE.kick]), sounds: [] },
  snare: { label: 'Snare', categories: build('snare', [...SN_DEFS, ...RETRO_REGGAE.snare]), sounds: [] },
  clap: { label: 'Clap', categories: build('clap', [...CLAP_DEFS, ...RETRO_REGGAE.clap]), sounds: [] },
  hat: { label: 'Closed Hat', categories: build('hat', [...HAT_DEFS, ...RETRO_REGGAE.hat]), sounds: [] },
  openhat: { label: 'Open Hat', categories: build('openhat', [...OPEN_DEFS, ...RETRO_REGGAE.openhat]), sounds: [] },
  shaker: { label: 'Shaker', categories: build('shaker', [...SHAKER_DEFS, ...RETRO_REGGAE.shaker]), sounds: [] },
  tom: { label: 'Tom', categories: build('tom', [...TOM_DEFS, ...RETRO_REGGAE.tom]), sounds: [] },
  bass808: { label: '808', categories: build('bass808', [...BASS808_DEFS, ...RETRO_REGGAE.bass808]), sounds: [] },
};
export const SOUND_FAMILIES = Object.keys(LIBRARIES) as SoundFamily[];
for (const [f, l] of Object.entries(LIBRARIES)) { l.categories.push(recordedCategory(f as SoundFamily), recordedCategory(f as SoundFamily, LOFI_DRUM_CATEGORY, LOFI_DRUMS)); l.sounds = l.categories.flatMap((c) => c.sounds); }
export const KICK_CATEGORIES = LIBRARIES.kick.categories;
export const KICK_SOUNDS = LIBRARIES.kick.sounds;
const FAMILY_VOICE: Record<SoundFamily, DrumVoice> = { kick: 'kick', snare: 'snare', clap: 'clap', hat: 'hat', openhat: 'openhat', shaker: 'shaker', tom: 'tom', bass808: '808' };

export const CUSTOM_CATEGORY = 'Custom';
/** How many Custom slots the first version had (Custom is unlimited now; kept for bringing old saves over). */
export const CUSTOM_SLOTS = 9;

/** A user-saved slot (synced to the account; the pad that uses it carries its full settings). */
export interface CustomKick { id: string; name: string; pad: Partial<DrumPad>; /** Bass / Keys / Pad custom sounds: the synth settings */ synth?: SynthParams }
export type CustomSound = CustomKick;

export function customSound(c: CustomSound, family: SoundFamily = 'kick'): PadSound {
  const p = c.pad;
  const n = p.rootNote ?? 31;
  return { key: `custom:${c.id}`, name: c.name, desc: p.voice === 'sample' ? 'your sample' : `your saved ${LIBRARIES[family].label.toLowerCase()}${p.pitched ? ' · ' + NOTE[n % 12] + (Math.floor(n / 12) - 1) : ''}`, voice: p.voice ?? FAMILY_VOICE[family], rootNote: n, decay: p.decay ?? 0.3, gain: p.gain ?? 0.8, shape: p.shape, pad: p };
}

/** What gets saved into a custom slot: everything about the sound, nothing about its place in the kit. */
export function snapshotPad(pad: DrumPad): Partial<DrumPad> {
  const { id: _id, name: _name, preset: _preset, role: _role, mute: _mute, solo: _solo, ...rest } = structuredClone(pad);
  return rest;
}

/** Which library (if any) a pad gets: by voice or name, or a pad already using one of its sounds. */
export function familyOf(pad: DrumPad): SoundFamily | null {
  if (pad.role) return pad.role;
  const n = pad.name;
  if (pad.voice === 'kick' || pad.voice === 'akick' || /kick/i.test(n)) return 'kick';
  if (pad.voice === 'snare' || pad.voice === 'asnare' || /snare/i.test(n)) return 'snare';
  if (pad.voice === 'clap' || /clap/i.test(n)) return 'clap';
  if (pad.voice === 'openhat' || (/hat/i.test(n) && /open/i.test(n))) return 'openhat';
  if (pad.voice === 'hat' || pad.voice === 'ahat' || /hat/i.test(n)) return 'hat';
  if (pad.voice === 'shaker' || /shaker/i.test(n)) return 'shaker';
  if (pad.voice === 'tom' || /\btom\b/i.test(n)) return 'tom';
  if (pad.voice === '808' || /808/.test(n)) return 'bass808';
  if (pad.preset) for (const f of SOUND_FAMILIES) if (LIBRARIES[f].sounds.some((s) => s.key === pad.preset)) return f;
  return null;
}
export function isKickPad(pad: DrumPad): boolean { return familyOf(pad) === 'kick'; }

/** The pad with a sound applied (keeps the pad's id, name and position in the kit). */
export function withSound(pad: DrumPad, s: PadSound): DrumPad {
  const role = familyOf(pad) ?? undefined;
  if (s.pad) {
    const next = { ...structuredClone(s.pad), id: pad.id, name: pad.name, preset: s.key, role } as DrumPad;
    delete next.mute; delete next.solo;
    if (!s.pad.fx?.length) { if (pad.fx?.length) next.fx = structuredClone(pad.fx); else delete next.fx; } // a sound with its own effects brings them; otherwise the pad keeps its effects
    if (pad.mute) next.mute = true;
    if (pad.solo) next.solo = true;
    // where the drum sits (pan) and its choke group belong to the slot, not the sound
    delete next.pan; delete next.choke;
    if (pad.pan) next.pan = pad.pan;
    if (pad.choke != null) next.choke = pad.choke; // 0 = None, chosen on purpose
    return next;
  }
  const next: DrumPad = { ...pad, voice: s.voice, pitched: canPitch(s.voice), rootNote: canPitch(s.voice) ? s.rootNote : pad.rootNote, tuneCents: 0, decay: s.decay, gain: s.gain, assetId: null, sourceTuning: '432', preset: s.key, role };
  if (s.shape) next.shape = { ...s.shape }; else delete next.shape;
  delete next.start; delete next.end; delete next.matchTempo;
  return next;
}

/** Which sound the pad currently is (its key), including the original sounds of older projects. */
export function currentSound(pad: DrumPad): string | null {
  const fam = familyOf(pad);
  if (pad.preset) return (fam && LEGACY[fam]?.[pad.preset] && !LIBRARIES[fam].sounds.some((x) => x.key === pad.preset)) ? LEGACY[fam]![pad.preset] : pad.preset;
  if (pad.shape || !fam) return null;
  // older pads without a preset: the library's unshaped sound for this voice (the original sound)
  return LIBRARIES[fam].sounds.find((x) => x.voice === pad.voice && !x.shape && !x.pad)?.key ?? null;
}

/** The category a sound key lives in (Custom for user slots). */
export function categoryOf(key: string | null, family: SoundFamily = 'kick'): string {
  if (key?.startsWith('custom:')) return CUSTOM_CATEGORY;
  const cats = LIBRARIES[family].categories;
  return cats.find((c) => c.sounds.some((s) => s.key === key))?.name ?? cats[0].name;
}
