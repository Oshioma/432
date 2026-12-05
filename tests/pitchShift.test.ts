import { describe, expect, it } from 'vitest';
import { pitchShift } from '../src/dsp/pitchShift';
import { yin, estimateClipPitch } from '../src/dsp/pitchDetect';
import { CENTS_440_TO_432 } from '../src/core/tuning';

const SR = 44100;
function sine(freq: number, sec: number, vibratoCents = 0) {
  const n = Math.round(sec * SR);
  const x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f = freq * Math.pow(2, (vibratoCents * Math.sin(2 * Math.PI * 5 * (i / SR))) / 1200);
    ph += (2 * Math.PI * f) / SR;
    x[i] = 0.5 * Math.sin(ph) + 0.2 * Math.sin(2 * ph);
  }
  return x;
}
function measure(x: Float32Array) {
  const mid = Math.floor(x.length / 2);
  return yin(x.subarray(mid, mid + 4096), SR).freq;
}

describe('440 → 432 conversion', () => {
  it('preserves duration exactly (stereo, odd length)', () => {
    for (const sec of [0.5, 1.37, 3]) {
      const L = sine(440, sec), R = sine(660, sec);
      const out = pitchShift([L, R], SR, CENTS_440_TO_432);
      expect(out).toHaveLength(2);
      expect(out[0].length).toBe(L.length);
      expect(out[1].length).toBe(R.length);
    }
  });
  it('moves A 440 onto 432 Hz', () => {
    const out = pitchShift([sine(440, 2)], SR, CENTS_440_TO_432);
    expect(measure(out[0])).toBeGreaterThan(431);
    expect(measure(out[0])).toBeLessThan(433);
  });
  it('keeps energy at the start and end (timing preserved, no shift of onsets)', () => {
    const x = new Float32Array(SR * 2);
    // a burst at 1.0 s
    const b = sine(440, 0.1);
    x.set(b, SR);
    const y = pitchShift([x], SR, CENTS_440_TO_432)[0];
    const onset = (a: Float32Array) => a.findIndex((v) => Math.abs(v) > 0.05);
    expect(Math.abs(onset(y) - onset(x))).toBeLessThan(SR * 0.025); // within one analysis frame
  });
  it('preserves vibrato (does not flatten pitch movement)', () => {
    const out = pitchShift([sine(440, 2, 40)], SR, CENTS_440_TO_432)[0];
    const fs: number[] = [];
    for (let p = 4410; p + 2048 < out.length - 4410; p += 1024) fs.push(yin(out.subarray(p, p + 2048), SR).freq);
    const spread = 1200 * Math.log2(Math.max(...fs) / Math.min(...fs));
    expect(spread).toBeGreaterThan(40);
  });
});

describe('pitch estimate', () => {
  it('identifies a clean 440-tuned note and a 432-tuned note', () => {
    expect(estimateClipPitch(sine(440, 1.5), SR)?.likely).toBe('440');
    expect(estimateClipPitch(sine(432, 1.5), SR)?.likely).toBe('432');
    expect(estimateClipPitch(sine(329.63, 1.5), SR)?.likely).toBe('440');
  });
  it('refuses to classify chords', () => {
    const a = sine(261.63, 1.5), b = sine(329.63, 1.5), c = sine(392, 1.5), d = sine(466.16, 1.5);
    const mix = a.map((v, i) => (v + b[i] + c[i] + d[i]) / 4);
    const e = estimateClipPitch(mix, SR);
    expect(e === null || e.likely === null).toBe(true);
  });
  it('returns null for silence', () => expect(estimateClipPitch(new Float32Array(SR), SR)).toBeNull());
});
