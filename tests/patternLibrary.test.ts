import { describe, it, expect } from 'vitest';
import { BUILTIN_PATTERNS, BUILTIN_GENRES, builtinPattern } from '../src/core/patternLibrary';

describe('built-in drum patterns', () => {
  it('has 158 patterns with unique ids, 16-step rows and a sensible tempo', () => {
    expect(BUILTIN_PATTERNS.length).toBe(158);
    expect(new Set(BUILTIN_PATTERNS.map((p) => p.id)).size).toBe(158);
    for (const p of BUILTIN_PATTERNS) {
      expect(p.pattern.rows.length).toBeGreaterThan(1);
      for (const r of p.pattern.rows) expect(r.steps.length).toBe(16);
      expect(p.bpm).toBeGreaterThanOrEqual(60);
      expect(p.bpm).toBeLessThanOrEqual(180);
      expect(builtinPattern(p.id)).toBe(p);
    }
  });
  it('no two patterns are the same groove (so the menu can tell which one a clip is on)', () => {
    const key = (p: (typeof BUILTIN_PATTERNS)[number]) => JSON.stringify([p.pattern.swing ?? 0, p.pattern.rows.map((r) => [r.role, r.steps])]);
    expect(new Set(BUILTIN_PATTERNS.map(key)).size).toBe(BUILTIN_PATTERNS.length);
    for (const g of BUILTIN_GENRES) expect(BUILTIN_PATTERNS.filter((p) => p.genre === g).length).toBeGreaterThanOrEqual(6);
  });
  it('has the reggae set, including one made here', () => {
    const reggae = BUILTIN_PATTERNS.filter((p) => p.genre === 'Reggae').map((p) => p.name);
    expect(reggae).toEqual(['One Drop', 'Steppers', 'Rockers', 'Rub-a-Dub', 'Lion Heartbeat', 'Dancehall', 'Ska', 'Lovers Rock', 'Digital Riddim', 'Rocksteady', 'Flying Cymbal', 'Early Reggae', 'Militant Steppers', 'Ragga']);
    expect(BUILTIN_GENRES.length).toBe(20);
    expect(builtinPattern('nope')).toBeUndefined();
  });
});
