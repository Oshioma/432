import { test, expect } from 'vitest';
import { SYNTH_FAMILIES, SYNTH_LIBRARIES } from '../src/core/synthSounds';
import { LIBRARIES, SOUND_FAMILIES } from '../src/core/padSounds';
import { SYNTH_PRESETS } from '../src/core/project';

test('synth libraries: 10 categories × 9 (Retro + Reggae last), names unique everywhere, originals unchanged', () => {
  const drum = new Set(SOUND_FAMILIES.flatMap((f) => LIBRARIES[f].sounds.map((s) => s.name)));
  const seen = new Map<string, string>();
  const clash: string[] = [];
  for (const f of SYNTH_FAMILIES) {
    const l = SYNTH_LIBRARIES[f];
    expect(l.categories.length).toBe(10);
    expect(l.categories.slice(-2).map((c) => c.name)).toEqual(['Retro', 'Reggae']);
    for (const c of l.categories) expect(c.sounds.length, `${f} ${c.name}`).toBe(9);
    for (const s of l.sounds) {
      if (drum.has(s.name)) clash.push(`${s.name} (${f} / drums)`);
      if (seen.has(s.name)) clash.push(`${s.name} (${f} / ${seen.get(s.name)})`);
      seen.set(s.name, f);
      expect(s.params.preset).toBe(s.key);
    }
  }
  expect(clash, 'names used twice').toEqual([]);
  expect(seen.size).toBe(270);
  for (const name of Object.keys(SYNTH_PRESETS)) {
    const s = SYNTH_FAMILIES.flatMap((f) => SYNTH_LIBRARIES[f].sounds).find((x) => x.key === name);
    expect(s?.params, name).toEqual(SYNTH_PRESETS[name]);
  }
});
