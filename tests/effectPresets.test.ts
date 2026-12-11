import { describe, it, expect } from 'vitest';
import { EFFECT_PRESETS, EFFECT_PRESET_CATEGORIES, matchEffectPreset } from '../src/core/effectPresets';

describe('Effects presets', () => {
  it('has 73 presets in 9 categories, unique names, every knob 0..1, no brand names', () => {
    expect(EFFECT_PRESETS.length).toBe(73);
    expect(EFFECT_PRESET_CATEGORIES.length).toBe(9);
    expect(new Set(EFFECT_PRESETS.map((p) => p.id)).size).toBe(EFFECT_PRESETS.length);
    for (const p of EFFECT_PRESETS) {
      const v = Object.values(p.values);
      expect(v.length).toBe(8);
      for (const x of v) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); }
      expect(v.some((x) => x > 0), p.name).toBe(true);
      expect(p.name + p.desc).not.toMatch(/roland|lexicon|eventide|valhalla|ableton|logic|fl studio|native instruments|maschine|korg|boss|space echo|tubby|steinway|yamaha/i);
    }
  });
  it('no two presets set the knobs the same, so the panel can tell which one is on', () => {
    for (const p of EFFECT_PRESETS) expect(matchEffectPreset(p.values)).toBe(p);
    expect(matchEffectPreset({ drive: 0, crush: 0, filter: 0, reso: 0, chorus: 0, delay: 0, reverb: 0, width: 0 })).toBeUndefined();
  });
});
