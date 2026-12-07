import { expect, test } from 'vitest';
import { FX_DEFS, FX_TYPES, activeFx, defaultParam, fxTail, intensity, isEdited, newFx, noteHz, padFxTail, resetFx, splitAtReverse, withPreset } from '../src/core/padFx';
import { LIBRARIES, snapshotPad, withSound } from '../src/core/padSounds';
import { defaultDrumPads } from '../src/core/project';

test('13 per-drum effects, each with presets whose settings are all within its knobs', () => {
  expect(FX_TYPES).toHaveLength(20);
  expect(FX_TYPES.filter((t) => FX_DEFS[t].drum)).toHaveLength(13);
  for (const t of FX_TYPES) expect(FX_DEFS[t].cat, t).toBeTruthy();
  expect(FX_TYPES[0]).toBe('reverse');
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

test('intensity and defaults: a dial’s default is its preset’s value; Reset puts every dial and the intensity back', () => {
  const fx = withPreset(newFx('space', 60), 'Hall');
  expect(intensity(fx)).toBe(1);
  expect(isEdited(fx, 60)).toBe(false);
  const moved = { ...fx, amount: 0.4, params: { ...fx.params, size: 0.95, mix: 0.1 } };
  expect(isEdited(moved, 60)).toBe(true);
  expect(defaultParam(moved, 'size', 60)).toBe(0.7);
  const back = resetFx(moved, 60);
  expect(back.preset).toBe('Hall');
  expect(back.params).toEqual(FX_DEFS.space.presets.find((p) => p.name === 'Hall')!.params);
  expect(intensity(back)).toBe(1);
  expect(isEdited(back, 60)).toBe(false);
  const res = { ...newFx('resonator', 50), params: { ...newFx('resonator', 50).params, note: 62 } };
  expect(defaultParam(res, 'note', 50)).toBe(50);
  expect(isEdited(res, 50)).toBe(false); // a different note is a choice, not an edit… but ↺ still offers the drum's note
});

test('Reverse splits the chain: effects above it are reversed with the hit, those below process the reversed hit', () => {
  const [a, b, c] = [newFx('echo', 60), newFx('reverse', 60), newFx('crush', 60)];
  expect(splitAtReverse([a, b, c])).toEqual([[a], b, [c]]);
  expect(splitAtReverse([a, c])).toEqual([[a, c], null, []]);
});

test('activeFx keeps only the effects that are on, in chain order (Reverse first, Space last)', () => {
  const list = [newFx('space', 60), { ...newFx('drive', 60), on: false }, newFx('crush', 60), newFx('reverse', 60)];
  expect(activeFx(list).map((f) => f.type)).toEqual(['reverse', 'crush', 'space']);
  expect(activeFx(undefined)).toEqual([]);
});
