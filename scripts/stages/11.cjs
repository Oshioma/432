// Stage 11 (post-release): snare library — its own 8 categories (Studio … Reggaeton) + Custom,
// 9 snares each, click previews, double-click keeps, every built-in snare on its 432 note in the export, Custom slots.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

stages[11] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(d.defaultValue()) : d.accept()));
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const SN = await H(page, () => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads.findIndex((p) => p.name === 'Snare'));
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
  await page.click('.drumside >> xpath=..', { trial: true }).catch(() => {});
  await page.locator('[data-testid^=padsel-]', { hasText: /^Snare( ·|$)/ }).first().click();
  await page.waitForSelector('[data-testid="snarecat-Studio"]');

  const snarePad = () => H(page, (i) => { const p = window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[i]; return { preset: p.preset ?? null, voice: p.voice, root: p.rootNote, pitched: p.pitched, decay: p.decay, shape: p.shape ?? null }; }, SN);
  // body pitch of the exported snare: low-pass the first 30–110 ms (removes the wire noise), then autocorrelate (100–420 Hz)
  const exported = () => H(page, async (i) => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'drums'); const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[i][0] = 1;
    P.clips = [{ id: 's', type: 'drums', trackId: t.id, start: 0, length: 4, name: 's', steps, patternOffset: 0 }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; }); P.loop.enabled = false;
    const full = await H.renderProject(P, { from: 0, to: 1, tail: 0, limiter: false });
    let peak = 0; { const f = full.getChannelData(0); for (let k = 0; k < full.sampleRate * 0.3; k++) peak = Math.max(peak, Math.abs(f[k])); }
    // pitch: the tonal body only (wires / clap / click are noise and have no note)
    const pad = t.drums.pads[i]; pad.shape = { ...(pad.shape ?? {}), noise: 0, clap: 0, click: 0 };
    const b = await H.renderProject(P, { from: 0, to: 1, tail: 0, limiter: false });
    const d = b.getChannelData(0), sr = b.sampleRate;
    const a = Math.exp(-2 * Math.PI * 500 / sr); const y = new Float32Array(Math.round(sr * 0.12)); let z1 = 0, z2 = 0;
    for (let k = 0; k < y.length; k++) { z1 = (1 - a) * d[k] + a * z1; z2 = (1 - a) * z1 + a * z2; y[k] = z2; }
    const s0 = Math.round(0.03 * sr), n = Math.round(0.05 * sr); let best = 0, bestR = -1; const r = [];
    for (let lag = Math.floor(sr / 420); lag <= Math.ceil(sr / 100); lag++) { let c = 0, e1 = 0, e2 = 0; for (let k = s0; k < s0 + n; k++) { c += y[k] * y[k + lag]; e1 += y[k] * y[k]; e2 += y[k + lag] * y[k + lag]; } r[lag] = c / Math.sqrt(e1 * e2 + 1e-12); if (r[lag] > bestR) { bestR = r[lag]; best = lag; } }
    for (let lag = Math.floor(sr / 420); lag < best; lag++) if (r[lag] >= 0.97 * bestR && r[lag] >= (r[lag - 1] ?? -1) && r[lag] >= (r[lag + 1] ?? -1)) { best = lag; break; }
    return { hz: sr / best, peak };
  }, SN);

  const chips = await page.$$eval('[data-testid=pad-sounds] .soundcats .chip', (b) => b.map((x) => x.textContent.replace('✓', '').trim()));
  const cats = {};
  for (const c of chips.slice(0, -1)) { await page.click(`[data-testid="snarecat-${c}"]`); cats[c] = await page.$$eval('[data-testid=pad-sounds] .soundpad .sname', (b) => b.map((x) => x.textContent.trim())); }
  const names = Object.values(cats).flat();
  await page.click('[data-testid="snarecat-Studio"]');
  const keptName = await page.textContent('[data-testid=pad-sounds] .soundpad.kept .sname');
  ok('Snare has its own 8 categories (Studio … Reggaeton) + Custom, 9 snares in each, the original “Session” in use',
    chips.join(',') === 'Studio,Machine,Concrete,Club,Street,Gated 80s,Jungle,Reggaeton,Retro,Reggae,Recorded,Lo-fi,Custom' && Object.values(cats).every((l) => l.length === 9) && new Set(names).size === 108 && keptName === 'Session',
    chips.join(' · ') + ' · ' + Object.entries(cats).map(([c, l]) => `${c}: ${l.length}`).join(', '));
  const show = (n) => page.click(`[data-testid="snarecat-${Object.keys(cats).find((c) => cats[c].includes(n))}"]`);

  // preview isn't saved
  await show('Bounce'); await page.click('[data-testid="sound-Bounce"]'); await sleep(100);
  const during = await snarePad();
  ok('Single click previews a snare without changing the song', during.preset === null && /Previewing “Bounce”/.test(await page.textContent('[data-testid=sound-previewing]')), JSON.stringify(during));
  await page.keyboard.press('Escape');

  // every built-in snare: keep, export, measure
  const noteHz = (m) => 432 * Math.pow(2, (m - 69) / 12);
  const rows = [];
  for (const n of names.filter((x) => !cats.Recorded.includes(x) && !cats['Lo-fi'].includes(x))) { // recorded and Lo-fi snares: stages 15 and 19
    await show(n); await page.dblclick(`[data-testid="sound-${n}"]`); await sleep(50);
    const p = await snarePad(); const m = await exported();
    const cents = 1200 * Math.log2(m.hz / noteHz(p.root));
    const good = p.preset === n && m.peak > 0.05 && (p.pitched ? Math.abs(cents) < 35 : p.voice === 'asnare');
    rows.push({ good, txt: `${n} ${p.pitched ? m.hz.toFixed(1) + '/' + noteHz(p.root).toFixed(1) : 'unpitched'}` });
  }
  const bad = rows.filter((r) => !r.good);
  const kit = await H(page, () => !!document.querySelector('[data-testid=kit-432]'));
  ok('All 90 snares can be kept and export audibly; every pitched body sits on its 432 note (±35 ¢); kit stays “All beats at 432”', bad.length === 0 && kit,
    (bad.length ? 'BAD ' + bad.map((r) => r.txt).join(', ') + ' · ' : '') + rows.map((r) => r.txt).join(', '));

  // Custom snare slot
  await H(page, (i) => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[i]; Object.assign(p, { voice: 'snare', rootNote: 57, decay: 0.33, pitched: true, tuneCents: 0 }); delete p.shape; delete p.preset; }), SN);
  await page.click('[data-testid="snarecat-Custom"]');
  await page.click('[data-testid="custom-save-0"]');
  await page.waitForSelector('[data-testid="sound-My Session"]');
  await page.click('[data-testid="snarecat-Concrete"]'); await page.dblclick('[data-testid="sound-Shutter"]');
  await page.click('[data-testid="snarecat-Custom"]'); await page.dblclick('[data-testid="sound-My Session"]'); await sleep(80);
  const mine = await snarePad();
  const stored = await H(page, async () => { const s = await window.__432.idb.kvGet('customSounds:v2'); return { snare: s.snare.filter((x) => x.sound).length, note: document.querySelector('[data-testid=custom-sync-note]')?.textContent }; });
  ok('Custom snare: save, pick another, double-click yours → its settings come back (A3, decay 0.33); kept separately from kicks',
    /^custom:/.test(mine.preset) && mine.root === 57 && mine.decay === 0.33 && stored.snare === 1, `${JSON.stringify(mine)} · ${JSON.stringify(stored)}`);
  await page.click('[data-testid="remove-My Session"]');
  await page.waitForSelector('[data-testid="custom-save-0"]');
  ok('No page errors during Stage 11', errors.length === 0, errors.slice(0, 3).join(' | '));
};
