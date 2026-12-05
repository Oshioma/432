/** Project tuning reference. Every 432 Studio project is fixed at A4 = 432 Hz, 12-TET. */
export const PROJECT_A4 = 432;
export const STANDARD_A4 = 440;

/** Frequency for MIDI note n in 12-TET with the given A4 reference: a4 × 2^((n − 69) / 12). */
export function midiToFreq(note: number, a4: number = PROJECT_A4): number {
  return a4 * Math.pow(2, (note - 69) / 12);
}

/** Continuous (fractional) MIDI note for a frequency under the given reference. */
export function freqToMidi(freq: number, a4: number = PROJECT_A4): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function centsBetween(fromHz: number, toHz: number): number {
  return 1200 * Math.log2(toHz / fromHz);
}

export function centsToRatio(cents: number): number {
  return Math.pow(2, cents / 1200);
}

/** Shift that moves material tuned to A4 = 440 onto A4 = 432 (≈ −31.77 cents). */
export const CENTS_440_TO_432 = centsBetween(STANDARD_A4, PROJECT_A4);

export type SourceTuning = '432' | '440' | 'unknown';

export function referenceFor(source: SourceTuning): number {
  return source === '440' ? STANDARD_A4 : PROJECT_A4;
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function noteName(note: number): string {
  const n = Math.round(note);
  return `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}
export function isBlackKey(note: number): boolean {
  return [1, 3, 6, 8, 10].includes(((note % 12) + 12) % 12);
}

/**
 * Playback-rate for a sampler voice: the sample's root note was recorded against
 * `source` (432/440/unknown→assumed 432) plus fine cents; the played note must land on the 432 grid.
 */
export function samplerPlaybackRate(
  playedNote: number,
  rootNote: number,
  source: SourceTuning,
  sourceFineCents = 0,
): number {
  const target = midiToFreq(playedNote, PROJECT_A4);
  const rootFreq = midiToFreq(rootNote, referenceFor(source)) * centsToRatio(sourceFineCents);
  return target / rootFreq;
}

export interface TuningAnalysis {
  freqHz: number;
  nearestNote: number;
  /** cents from the nearest note on the A4=440 grid */
  centsFrom440: number;
  /** cents from the nearest note on the A4=432 grid */
  centsFrom432: number;
  /** which grid fits better, or null if neither is clearly closer */
  likely: '432' | '440' | null;
}

function deviation(freq: number, a4: number) {
  const m = freqToMidi(freq, a4);
  const near = Math.round(m);
  return { near, cents: (m - near) * 100 };
}

/** Compare a single stable pitch against both grids. The grids are 31.77 ¢ apart, so a
 * margin is needed before calling one more likely. */
export function analyseFrequency(freqHz: number, margin = 8): TuningAnalysis {
  const d440 = deviation(freqHz, STANDARD_A4);
  const d432 = deviation(freqHz, PROJECT_A4);
  const a = Math.abs(d440.cents), b = Math.abs(d432.cents);
  let likely: '432' | '440' | null = null;
  if (a + margin < b && a < 12) likely = '440';
  else if (b + margin < a && b < 12) likely = '432';
  return { freqHz, nearestNote: d432.near, centsFrom440: d440.cents, centsFrom432: d432.cents, likely };
}
