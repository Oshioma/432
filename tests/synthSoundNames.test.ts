import { test, expect } from 'vitest';
import { SYNTH_FAMILIES, SYNTH_LIBRARIES } from '../src/core/synthSounds';
import { LIBRARIES, SOUND_FAMILIES } from '../src/core/padSounds';
import { SYNTH_PRESETS } from '../src/core/project';

test('synth libraries: 11 categories (9 each, plus Synthwave / Cinematic for Keys and Pad), then Retro + Reggae and Recorded, names unique everywhere, originals unchanged', () => {
  const drum = new Set(SOUND_FAMILIES.flatMap((f) => LIBRARIES[f].sounds.map((s) => s.name)));
  const seen = new Map<string, string>();
  const clash: string[] = [];
  for (const f of SYNTH_FAMILIES) {
    const l = SYNTH_LIBRARIES[f];
    if (f === 'bells') { for (const s of l.sounds) { if (drum.has(s.name)) clash.push(`${s.name} (bells / drums)`); if (seen.has(s.name)) clash.push(`${s.name} (bells / ${seen.get(s.name)})`); seen.set(s.name, f); expect(s.params.preset).toBe(s.key); } continue; }
    const lofi = f !== 'synthbass';
    expect(l.categories.length).toBe(lofi ? 13 : 11);
    expect(l.categories.slice(lofi ? -4 : -3).map((c) => c.name)).toEqual(lofi ? ['Retro', 'Reggae', 'Recorded', 'Lo-fi'] : ['Retro', 'Reggae', 'Recorded']);
    for (const c of l.categories) expect(c.sounds.length, `${f} ${c.name}`).toBe(c.name === 'Recorded' ? ({ synthbass: 32, keys: 36, synthpad: 33 } as const)[f] : ({ Synthwave: 7, Cinematic: 6 } as Record<string, number>)[c.name] ?? 9);
    for (const s of l.sounds) {
      if (drum.has(s.name)) clash.push(`${s.name} (${f} / drums)`);
      if (seen.has(s.name)) clash.push(`${s.name} (${f} / ${seen.get(s.name)})`);
      seen.set(s.name, f);
      expect(s.params.preset).toBe(s.key);
    }
  }
  expect(clash, 'names used twice').toEqual([]);
  expect(seen.size).toBe(299 + 1 + 7 + 4 + 18 + 152 + 20 - 7 + 20 + 20 + 20 + 20);
  for (const name of Object.keys(SYNTH_PRESETS)) {
    const s = SYNTH_FAMILIES.flatMap((f) => SYNTH_LIBRARIES[f].sounds).find((x) => x.key === name);
    expect(s?.params, name).toEqual(SYNTH_PRESETS[name]);
  }
});

test('recorded Bass and Keys: real multisamples on the 432 grid, at most one zone every 2 semitones, no brand names', () => {
  for (const f of ['synthbass', 'keys', 'synthpad'] as const) {
    const cat = SYNTH_LIBRARIES[f].categories.find((c) => c.name === 'Recorded')!;
    for (const s of cat.sounds) {
      const z = s.params.sample!.zones;
      expect(z.length, s.name).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < z.length; i++) {
        expect(z[i].note - z[i - 1].note, s.name).toBeGreaterThanOrEqual(2);
        expect(z[i].note - z[i - 1].note, `${s.name} gap`).toBeLessThanOrEqual(7);
      }
      for (const x of z) {
        expect(x.assetId).toMatch(/^[0-9a-f]{64}$/);
        expect(x.file).toMatch(/^\/samples\/recorded-keys\/[a-z0-9-]+\.flac$/);
        if (x.loopEnd !== undefined) expect(x.loopEnd).toBeGreaterThan(x.loopStart! + 0.3);
      }
      expect(s.name + s.desc).not.toMatch(/steinway|kawai|yamaha|hohner|tx81z|knight|zuckermann/i);
    }
  }
});

test('Lo-fi: one recording each, stretched over the keyboard', () => {
  for (const f of ['keys', 'synthpad'] as const) {
    const cat = SYNTH_LIBRARIES[f].categories.find((c) => c.name === 'Lo-fi')!;
    expect(cat.sounds.length).toBe(9);
    for (const s of cat.sounds) expect(s.params.sample!.zones.length, s.name).toBe(1);
  }
});

test('Bells: 18 categories — recorded bells, gongs and struck metal between modelled ancient, temple, world, dream, hand, chime and synth bells', () => {
  const l = SYNTH_LIBRARIES.bells;
  expect(l.categories.map((c) => c.name)).toEqual(['Recorded Bells', 'Ancient Bells', 'Temples & Towers', 'World Bells', 'Recorded Gongs', 'World Gongs', 'Struck Metal', 'Dream Bells', 'Hand & Orchestral', 'Chimes & Gongs', 'Synth Bells', 'Folk & Ritual', 'Clocks & Signals', 'Ambient Bells', 'Steel & Glass', 'Fantasy Bells', 'Keyboards & Combs', 'Sea & Sky']);
  for (const c of l.categories) expect(c.sounds.length, c.name).toBe(l.categories.indexOf(c) < 8 ? 9 : 10);
  expect(l.categories.filter((c) => /gong/i.test(c.name)).length).toBe(3);
  for (const c of l.categories) for (const s of c.sounds) {
    const recorded = c.name.startsWith('Recorded') || c.name === 'Struck Metal';
    if (recorded) {
      expect(s.params.sample?.zones.length, s.name).toBeGreaterThanOrEqual(1);
      for (const z of s.params.sample!.zones) expect(z.file).toMatch(/^\/samples\/recorded-keys\/bells-[a-z0-9-]+\.flac$/);
    } else {
      const m = s.params.modes!;
      expect(m.partials.length, s.name).toBeGreaterThanOrEqual(3);
      for (const [r, lv, ring] of m.partials) { expect(r).toBeGreaterThan(0); expect(lv).toBeGreaterThan(0); expect(ring).toBeGreaterThan(0); }
    }
    expect(s.name + s.desc).not.toMatch(/steinway|kawai|yamaha|hohner|tx81z|knight|zuckermann/i);
  }
});
