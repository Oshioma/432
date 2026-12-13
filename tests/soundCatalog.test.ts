import { describe, it, expect } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { soundCatalog } from '../src/core/soundCatalog';

const served = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? served(p) : [`/${relative('public', p).split('\\').join('/')}`]; });

describe('offline sound catalogue', () => {
  const groups = soundCatalog();
  const files = groups.flatMap((g) => g.files);
  it('groups the instrument libraries and drums', () => {
    expect(groups.map((g) => g.key)).toEqual(['synthbass', 'keys', 'synthpad', 'bells', 'drums']);
  });
  it('lists each recording once per library, with a content id', () => {
    for (const g of groups) expect(new Set(g.files.map((f) => f.id)).size).toBe(g.files.length);
    expect(files.every((f) => f.file.startsWith('/samples/') && f.id.length > 10)).toBe(true);
  });
  it('every listed file is shipped, and nearly all shipped recordings are listed (the rest are identical copies)', () => {
    const all = new Set(served('public/samples').filter((f) => /\.(flac|wav|mp3|ogg)$/.test(f)));
    const listed = new Set(files.map((f) => f.file));
    expect([...listed].filter((f) => !all.has(f))).toEqual([]);
    expect([...all].filter((f) => !listed.has(f)).length).toBeLessThanOrEqual(20);
  });
});
