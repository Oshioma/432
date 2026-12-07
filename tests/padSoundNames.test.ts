import { test, expect } from 'vitest';
import { LIBRARIES, SOUND_FAMILIES } from '../src/core/padSounds';
test('every instrument: 12 categories × 9 sounds (Retro, Reggae, Recorded and Lo-fi on all), its own names (never the kick’s, never shared)', () => {
  const kick = new Set([...LIBRARIES.kick.sounds.map((s) => s.name), ...LIBRARIES.kick.categories.map((c) => c.name).filter((c) => !['Retro', 'Reggae', 'Recorded', 'Lo-fi'].includes(c))]);
  const seen = new Map<string, string>();
  for (const f of SOUND_FAMILIES) {
    const l = LIBRARIES[f];
    expect(l.categories.length).toBe(12);
    expect(l.categories.slice(-4).map((c) => c.name)).toEqual(['Retro', 'Reggae', 'Recorded', 'Lo-fi']);
    for (const c of l.categories) expect(c.sounds.length).toBe(9);
    for (const n of [...l.categories.map((c) => c.name).filter((c) => !['Retro', 'Reggae', 'Recorded', 'Lo-fi'].includes(c)), ...l.sounds.map((s) => s.name)]) {
      if (f !== 'kick') expect(kick.has(n), `${f}: ${n} is a kick name`).toBe(false);
      if (seen.has(n) && seen.get(n) !== f) throw new Error(`${n} in ${f} and ${seen.get(n)}`);
      seen.set(n, f);
    }
    expect(new Set(l.sounds.map((s) => s.name)).size).toBe(108);
  }
  console.log(SOUND_FAMILIES.map((f) => f + ': ' + LIBRARIES[f].categories.map((c) => c.name).join(', ')).join('\n'));
});
