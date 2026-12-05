import { describe, expect, it } from 'vitest';
import { clickDelays } from '../src/audio/recorder';
import { correctionRegions, estimateClipPitch, pitchTrack } from '../src/dsp/pitchDetect';

const SR = 44100;
describe('latency measurement', () => {
  it('finds a consistent round-trip delay from recorded clicks', () => {
    const rec = new Float32Array(SR * 3);
    const clicks = [0.4, 0.9, 1.4, 1.9, 2.4];
    let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.004;
    for (let i = 0; i < rec.length; i++) rec[i] = rnd();
    for (const c of clicks) { const s = Math.round((c + 0.0237) * SR); for (let i = 0; i < 200; i++) rec[s + i] += 0.6 * Math.sin(i * 0.14) * Math.exp(-i / 60); }
    const d = clickDelays(rec, SR, clicks)!;
    expect(d).toBeGreaterThan(0.0230); expect(d).toBeLessThan(0.0245);
  });
  it('returns null when nothing comes back', () => {
    expect(clickDelays(new Float32Array(SR * 3), SR, [0.4, 0.9, 1.4])).toBeNull();
  });
});

describe('note correction', () => {
  it('one constant offset per note; vibrato centre found despite ±15 ¢ wobble', () => {
    const x = new Float32Array(SR * 2); let ph = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR, note = t < 1 ? 60 : 64, c = (t < 1 ? 25 : -12) + 15 * Math.sin(2 * Math.PI * 5.5 * t);
      ph += (2 * Math.PI * 432 * Math.pow(2, (note - 69) / 12 + c / 1200)) / SR; x[i] = 0.5 * Math.sin(ph);
    }
    const r = correctionRegions(pitchTrack(x, SR), SR);
    expect(r.length).toBe(2);
    expect(r[0].cents).toBeCloseTo(-25, 0);
    expect(r[1].cents).toBeCloseTo(12, 0);
  });
  it('chords give no single-pitch estimate', () => {
    const f = [-9, -5, -2].map((k) => 432 * Math.pow(2, k / 12));
    const x = Float32Array.from({ length: SR * 2 }, (_, i) => f.reduce((s, ff) => s + Math.sin((2 * Math.PI * ff * i) / SR), 0) / 3);
    expect(estimateClipPitch(x, SR)).toBeNull();
    const one = Float32Array.from({ length: SR * 2 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / SR));
    expect(estimateClipPitch(one, SR)?.likely).toBe('440');
  });
});
