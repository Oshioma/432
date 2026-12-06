import { freqToMidi, midiToFreq, centsToRatio, noteName } from './tuning';
import type { DrumPad, DrumVoice, Project } from './types';

/**
 * Pitch facts for drum voices — one source of truth for the sound engine and the pad panel.
 *
 * - DESIGNED_HZ: voices with a definite note when unpitched (the body tone they were designed around).
 *   Ticking “Pitched” moves that tone onto the 432 grid (root note + tune).
 * - ALWAYS_PITCHED: voices that are tuned instruments and always play their root note on the 432 grid.
 * - Everything else (hats, claps, shakers, cymbals, rim, acoustic snare, tambourine) has no definite pitch.
 */
export const DESIGNED_HZ: Partial<Record<DrumVoice, number>> = { kick: 48, snare: 185, akick: 58 };
export const ALWAYS_PITCHED: DrumVoice[] = ['tom', '808', 'conga', 'bongo', 'djembe', 'clave', 'cowbell'];

export function canPitch(voice: DrumVoice): boolean {
  return voice === 'sample' || DESIGNED_HZ[voice] != null || ALWAYS_PITCHED.includes(voice);
}

/** The pad's current body frequency in Hz, or null when it has no definite pitch (or is a sample). */
export function padBodyHz(pad: DrumPad): number | null {
  if (pad.voice === 'sample') return null;
  if (pad.pitched || ALWAYS_PITCHED.includes(pad.voice)) return midiToFreq(pad.rootNote) * centsToRatio(pad.tuneCents);
  return DESIGNED_HZ[pad.voice] ?? null;
}

/** Nearest note on the 432 grid to a frequency. */
export function nearestNote(hz: number): number {
  return Math.round(freqToMidi(hz));
}

/** Key names as the Tuning View shows them. */
export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** The song key's tonic (pitch class 0–11) — the Tuning View's key, A minor when none is set. */
export function songTonic(p: Project): number {
  return (p.key ?? { tonic: 9, mode: 'minor' }).tonic;
}

/** The note of pitch class `tonic` closest to `hz` (the key note an octave up or down, whichever is nearer). */
export function keyNoteNear(hz: number, tonic: number): number {
  const m = freqToMidi(hz);
  let best = 0, bestD = Infinity;
  for (let n = 12; n <= 108; n++) {
    if (((n % 12) + 12) % 12 !== tonic) continue;
    const d = Math.abs(n - m);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

export function describeNote(n: number): string {
  return `${noteName(n)} (${midiToFreq(n).toFixed(2)} Hz)`;
}
