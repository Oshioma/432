import { test, expect } from 'vitest';
import { DRUM_KITS } from '../src/core/project';
import { LIBRARIES, familyOf } from '../src/core/padSounds';

test('every kit builds; recorded kits use only real recordings (one per pad, all CC0 files)', () => {
  for (const [name, make] of Object.entries(DRUM_KITS)) {
    const pads = make();
    expect(pads.length, name).toBe(8);
    const lofi = name.startsWith('Lo-fi');
    if (!name.startsWith('Recorded') && !lofi) continue;
    for (const p of pads) {
      const fam = familyOf(p)!;
      const s = LIBRARIES[fam].sounds.find((x) => x.key === p.preset);
      expect(s?.file, `${name} ${p.name}`).toMatch(lofi ? /^\/samples\/lofi-drums\// : /^\/samples\/recorded\//);
      expect(p.voice).toBe('sample');
      expect(p.assetId).toBe(s!.pad!.assetId);
    }
  }
  expect(Object.keys(DRUM_KITS)).toContain('Lo-fi Tape');
  expect(Object.keys(DRUM_KITS).filter((k) => k.startsWith('Recorded'))).toEqual(['Recorded Studio', 'Recorded Orchestra', 'Recorded Hand Drums', 'Recorded Roots Reggae']);
});
