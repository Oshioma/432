import { describe, expect, it } from 'vitest';
import { CENTS_440_TO_432, analyseFrequency, freqToMidi, midiToFreq, samplerPlaybackRate } from '../src/core/tuning';

describe('MIDI → frequency at A4 = 432 Hz', () => {
  it('note 69 is exactly 432 Hz', () => expect(midiToFreq(69)).toBe(432));
  it('follows 432 × 2^((n − 69) / 12)', () => {
    for (const n of [0, 21, 36, 48, 57, 60, 64, 72, 81, 108, 127]) {
      expect(midiToFreq(n)).toBeCloseTo(432 * Math.pow(2, (n - 69) / 12), 9);
    }
    expect(midiToFreq(60)).toBeCloseTo(256.8687, 3); // middle C at 432
    expect(midiToFreq(81)).toBeCloseTo(864, 9);
    expect(midiToFreq(57)).toBeCloseTo(216, 9);
  });
  it('round-trips through freqToMidi', () => {
    for (let n = 0; n < 128; n++) expect(freqToMidi(midiToFreq(n))).toBeCloseTo(n, 9);
  });
  it('440 → 432 is about −31.77 cents', () => expect(CENTS_440_TO_432).toBeCloseTo(-31.7667, 3));
  it('sampler pitch uses root note and source tuning', () => {
    // a sample of A4 tuned to 440 must be slowed to land on 432
    expect(samplerPlaybackRate(69, 69, '440')).toBeCloseTo(432 / 440, 9);
    expect(samplerPlaybackRate(69, 69, '432')).toBe(1);
    // octave above the root doubles
    expect(samplerPlaybackRate(72, 60, '432')).toBeCloseTo(2, 9);
    expect(samplerPlaybackRate(72, 60, '440')).toBeCloseTo((2 * 432) / 440, 9);
  });
  it('classifies frequencies against both grids', () => {
    expect(analyseFrequency(440).likely).toBe('440');
    expect(analyseFrequency(432).likely).toBe('432');
    expect(analyseFrequency(329.63).likely).toBe('440'); // E4 @ 440
    expect(analyseFrequency(436).likely).toBe(null); // in between
  });
});
