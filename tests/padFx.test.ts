import { expect, test } from 'vitest';
import { FX_DEFS, FX_TYPES, MAX_PAD_FX, fxTail, newFx, noteHz, padFxTail, withPreset } from '../src/core/padFx';
import { LIBRARIES, snapshotPad, withSound } from '../src/core/padSounds';
import { defaultDrumPads } from '../src/core/project';

test('12 per-drum effects, each with presets whose settings are all within its knobs', () => {
  expect(FX_TYPES).toHaveLength(12);
  expect(MAX_PAD_FX).toBe(3);
  for (const t of FX_TYPES) {
    const d = FX_DEFS[t];
    expect(d.presets.length, t).toBeGreaterThanOrEqual(3);
    for (const p of d.presets) for (const [k, v] of Object.entries(p.params)) {
      const def = d.params.find((x) => x.key === k)!;
      expect(def, `${t} ${p.name} ${k}`).toBeTruthy();
      expect(v).toBeGreaterThanOrEqual(def.min); expect(v).toBeLessThanOrEqual(def.max);
    }
  }
});

test('tuned effects start on the drum’s note, keep it across presets, and sit on the 432 grid', () => {
  const r = newFx('resonator', 54);
  expect(r.params.note).toBe(54);
  expect(withPreset(r, 'Bell').params.note).toBe(54);
  expect(noteHz(69)).toBe(432);
});

test('tails: echo and space ring on, a dry effect adds none; tails add up along the chain', () => {
  const echo = newFx('echo', 60), space = newFx('space', 60), tone = newFx('tone', 60);
  expect(fxTail(echo, 120)).toBeGreaterThan(0.25);
  expect(fxTail(space, 120)).toBeGreaterThan(0.3);
  expect(fxTail(tone, 120)).toBe(0);
  expect(padFxTail([echo, space], 120)).toBeCloseTo(fxTail(echo, 120) + fxTail(space, 120));
  expect(fxTail({ ...echo, on: false }, 120)).toBe(0);
});

test('a drum keeps its effects when another sound is chosen, and they are saved with it to Custom', () => {
  const pad = { ...defaultDrumPads()[1], fx: [newFx('crush', 60)] };
  for (const s of [LIBRARIES.snare.categories[0].sounds[1], LIBRARIES.snare.categories.find((c) => c.name === 'Recorded')!.sounds[0]]) {
    expect(withSound(pad, s).fx?.[0].type).toBe('crush');
  }
  expect(snapshotPad(pad).fx?.[0].type).toBe('crush');
});
