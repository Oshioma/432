import { test, expect } from 'vitest';
import { LIBRARIES, SOUND_FAMILIES } from '../src/core/padSounds';
test('every instrument: 11 categories × 9 sounds (Retro, Reggae and Recorded on all), its own names (never the kick’s, never shared)', () => {
  const kick = new Set([...LIBRARIES.kick.sounds.map((s) => s.name), ...LIBRARIES.kick.categories.map((c) => c.name).filter((c) => !['Retro', 'Reggae', 'Recorded'].includes(c))]);
  const seen = new Map<string, string>();
  for (const f of SOUND_FAMILIES) {
    const l = LIBRARIES[f];
    expect(l.categories.length).toBe(11);
    expect(l.categories.slice(-3).map((c) => c.name)).toEqual(['Retro', 'Reggae', 'Recorded']);
    for (const c of l.categories) expect(c.sounds.length).toBe(9);
    for (const n of [...l.categories.map((c) => c.name).filter((c) => !['Retro', 'Reggae', 'Recorded'].includes(c)), ...l.sounds.map((s) => s.name)]) {
      if (f !== 'kick') expect(kick.has(n), `${f}: ${n} is a kick name`).toBe(false);
      if (seen.has(n) && seen.get(n) !== f) throw new Error(`${n} in ${f} and ${seen.get(n)}`);
      seen.set(n, f);
    }
    expect(new Set(l.sounds.map((s) => s.name)).size).toBe(99);
  }
  console.log(SOUND_FAMILIES.map((f) => f + ': ' + LIBRARIES[f].categories.map((c) => c.name).join(', ')).join('\n'));
});
