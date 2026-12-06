import type { DrumPad, DrumVoice, KickShape } from './types';

/**
 * Sound lists for drum pads (click to preview, double-click to keep). Every sound is synthesized in the browser
 * (provenance: SOUNDS.md — no samples, nothing licensed) and sits on a note of the A4 = 432 Hz grid, so choosing
 * one keeps “All beats at 432”. Root notes: E1 28 · F1 29 · G1 31 · A1 33 · A#1 34 · C2 36 · D2 38.
 */
export interface PadSound {
  name: string;
  desc: string;
  voice: DrumVoice;
  rootNote: number;
  decay: number;
  gain: number;
  shape?: KickShape;
}

export const KICK_SOUNDS: PadSound[] = [
  { name: 'Classic', desc: 'the original electronic kick', voice: 'kick', rootNote: 31, decay: 0.45, gain: 0.8 },
  { name: 'Punchy', desc: 'fast drop, more click, a little drive', voice: 'kick', rootNote: 33, decay: 0.32, gain: 0.8, shape: { startRatio: 4.5, sweep: 0.045, click: 0.5, drive: 0.3 } },
  { name: 'Tight', desc: 'short and dry, sits under busy beats', voice: 'kick', rootNote: 36, decay: 0.18, gain: 0.85, shape: { startRatio: 3, sweep: 0.03, click: 0.6, clickHz: 4000 } },
  { name: 'Boom', desc: 'slow drop, long round body', voice: 'kick', rootNote: 29, decay: 0.9, gain: 0.8, shape: { startRatio: 2.5, sweep: 0.12, click: 0.1 } },
  { name: 'Sub', desc: 'deep, almost no click — felt more than heard', voice: 'kick', rootNote: 28, decay: 1.2, gain: 0.85, shape: { startRatio: 1.8, sweep: 0.15, click: 0.05 } },
  { name: 'Hard', desc: 'big click and heavy drive', voice: 'kick', rootNote: 34, decay: 0.4, gain: 0.75, shape: { startRatio: 5, sweep: 0.05, click: 0.7, clickHz: 5000, drive: 0.8 } },
  { name: 'Lo-fi', desc: 'triangle body, dull click, saturated', voice: 'kick', rootNote: 31, decay: 0.35, gain: 0.8, shape: { wave: 'triangle', click: 0.35, clickHz: 900, drive: 0.5 } },
  { name: 'Acoustic', desc: 'the acoustic kit kick (beater + shell)', voice: 'akick', rootNote: 34, decay: 0.38, gain: 0.8 },
  { name: '808 Long', desc: 'long tuned 808 — follows the song key', voice: '808', rootNote: 33, decay: 1.1, gain: 0.8 },
  { name: 'House', desc: 'clean four-on-the-floor kick, crisp top', voice: 'kick', rootNote: 33, decay: 0.5, gain: 0.8, shape: { startRatio: 3.5, sweep: 0.05, click: 0.35, clickHz: 3500, drive: 0.15 } },
  { name: 'Techno', desc: 'driven body with a mid knock', voice: 'kick', rootNote: 31, decay: 0.55, gain: 0.75, shape: { startRatio: 4, sweep: 0.06, click: 0.4, drive: 0.5, knock: 0.3 } },
  { name: 'Rumble', desc: 'long distorted low tail', voice: 'kick', rootNote: 29, decay: 1.4, gain: 0.7, shape: { startRatio: 2.2, sweep: 0.1, click: 0.15, drive: 0.6 } },
  { name: 'Gabber', desc: 'very fast drop, maximum drive', voice: 'kick', rootNote: 36, decay: 0.3, gain: 0.65, shape: { startRatio: 6, sweep: 0.025, click: 0.8, clickHz: 5000, drive: 1 } },
  { name: 'Soft', desc: 'gentle, no click — for quiet songs', voice: 'kick', rootNote: 31, decay: 0.35, gain: 0.85, shape: { startRatio: 2, sweep: 0.09, click: 0, clickHz: 800 } },
  { name: 'Knock', desc: 'short woody knock, very little low end', voice: 'kick', rootNote: 38, decay: 0.14, gain: 0.85, shape: { startRatio: 3, sweep: 0.02, click: 0.7, clickHz: 3000, knock: 0.6 } },
  { name: 'Thud', desc: 'triangle body, dark and padded', voice: 'kick', rootNote: 28, decay: 0.6, gain: 0.85, shape: { wave: 'triangle', startRatio: 2, sweep: 0.1, click: 0.2, clickHz: 600 } },
  { name: 'Room', desc: 'deeper acoustic kick, longer shell ring', voice: 'akick', rootNote: 31, decay: 0.6, gain: 0.8 },
  { name: 'Trap 808', desc: 'very long 808 boom — follows the song key', voice: '808', rootNote: 31, decay: 1.6, gain: 0.8 },
];

/** Which sound list a pad gets — currently kicks (any pad playing a kick sound). */
export function padSoundList(pad: DrumPad): PadSound[] | null {
  if (pad.voice === 'kick' || pad.voice === 'akick') return KICK_SOUNDS;
  if (pad.preset && KICK_SOUNDS.some((s) => s.name === pad.preset)) return KICK_SOUNDS;
  return null;
}

/** The pad with a sound from its list applied (keeps the pad's id, name and position in the kit). */
export function withSound(pad: DrumPad, s: PadSound): DrumPad {
  const next: DrumPad = { ...pad, voice: s.voice, pitched: true, rootNote: s.rootNote, tuneCents: 0, decay: s.decay, gain: s.gain, assetId: null, sourceTuning: '432', preset: s.name };
  if (s.shape) next.shape = { ...s.shape }; else delete next.shape;
  delete next.start; delete next.end; delete next.matchTempo;
  return next;
}

/** Which sound in the list the pad currently is (by name, or the original kick for older projects). */
export function currentSound(pad: DrumPad, list: PadSound[]): string | null {
  if (pad.preset) return pad.preset;
  if (pad.voice === 'kick' && !pad.shape) return 'Classic';
  if (pad.voice === 'akick') return 'Acoustic';
  return null;
}
