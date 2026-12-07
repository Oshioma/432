// Stage 13 (post-release): shaker, tom and 808 libraries — each with its own 8 categories + Custom,
// 9 sounds per category (99 per instrument), click previews, double-click keeps, every sound exports audibly,
// shaker shows no note; every tom and 808 sits on its 432 note (measured), kit stays “All beats at 432”, Custom slot each.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FAMILIES = [
  { fam: 'shaker', pad: 'Shaker', original: 'Eggshell', pitched: false, cats: 'Egg,Maraca,Jingle,Grain,Club Shake,Tape Shake,Samba Shake,Rainmaker,Retro,Reggae,Recorded,Lo-fi,Custom' },
  { fam: 'tom', pad: 'Tom', original: 'Rack Tom', pitched: true, cats: 'Rack Toms,Floor Toms,Electro Toms,Tribal,Concert,Disco Drops,Dub Toms,Taiko,Retro,Reggae,Recorded,Lo-fi,Custom' },
  { fam: 'bass808', pad: '808', original: 'Original 808', pitched: true, cats: 'Trap Bass,Drill Bass,Deep Sub,Fuzz Bass,Punch Bass,Phonk,Jersey,Slide Bass,Retro,Reggae,Recorded,Lo-fi,Custom' },
];

stages[13] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(d.defaultValue()) : d.accept()));
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });

  for (const F of FAMILIES) {
    const idx = await H(page, (n) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads.findIndex((p) => p.name === n), F.pad);
    await page.locator('[data-testid^=padsel-]', { hasText: new RegExp(`^${F.pad}( ·|$)`) }).first().click();
    await page.waitForSelector(`[data-testid="${F.fam}cat-${F.cats.split(',')[0]}"]`);
    const pad = () => H(page, (i) => { const p = window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[i]; return { preset: p.preset ?? null, voice: p.voice, decay: p.decay, pitched: p.pitched, shape: p.shape ?? null }; }, idx);
    const peak = () => H(page, async (i) => {
      const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
      const t = P.tracks.find((x) => x.kind === 'drums'); const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[i][0] = 1;
      P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
      P.tracks.forEach((x) => { x.mute = x.id !== t.id; }); P.loop.enabled = false;
      const b = await H.renderProject(P, { from: 0, to: 1, tail: 0, limiter: false });
      const d = b.getChannelData(0); let m = 0; for (let k = 0; k < b.sampleRate * 0.5; k++) m = Math.max(m, Math.abs(d[k])); return m;
    }, idx);

    const hz = () => H(page, async (i) => {
      const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
      const t = P.tracks.find((x) => x.kind === 'drums'); const p = t.drums.pads[i]; const k = p.shape ?? {};
      p.shape = { ...k, noise: 0, click: 0, knock: 0, ring: 0, drive: 0 };
      const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[i][0] = 1;
      P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
      P.tracks.forEach((x) => { x.mute = x.id !== t.id; }); P.loop.enabled = false;
      const b = await H.renderProject(P, { from: 0, to: 3, tail: 0, limiter: false });
      const d = b.getChannelData(0), sr = b.sampleRate;
      let on = 0; while (on < d.length && Math.abs(d[on]) < 1e-4) on++;
      const s0 = on + Math.round(Math.min(0.4, (k.sweep ?? 0.05) * 3 + 0.02) * sr), n = Math.round(0.08 * sr), lo = Math.floor(sr / 320), hi = Math.ceil(sr / 30);
      const x = d.subarray(s0, s0 + n + hi); let best = 0, bestR = -1; const r = [];
      for (let lag = lo; lag <= hi; lag++) { let a = 0, e1 = 0, e2 = 0; for (let q = 0; q < n; q++) { a += x[q] * x[q + lag]; e1 += x[q] * x[q]; e2 += x[q + lag] * x[q + lag]; } r[lag] = a / Math.sqrt(e1 * e2 + 1e-12); if (r[lag] > bestR) { bestR = r[lag]; best = lag; } }
      for (let lag = lo + 1; lag < best; lag++) if (r[lag] >= 0.97 * bestR && r[lag] >= r[lag - 1] && r[lag] >= (r[lag + 1] ?? -1)) { best = lag; break; }
      return { hz: sr / best, root: p.rootNote, tune: p.tuneCents ?? 0 };
    }, idx);
    const noteHz = (m) => 432 * Math.pow(2, (m - 69) / 12);

    const chips = await page.$$eval('[data-testid=pad-sounds] .soundcats .chip', (b) => b.map((x) => x.textContent.replace('✓', '').trim()));
    const cats = {};
    for (const c of chips.slice(0, -1)) { await page.click(`[data-testid="${F.fam}cat-${c}"]`); cats[c] = await page.$$eval('[data-testid=pad-sounds] .soundpad .sname', (b) => b.map((x) => x.textContent.trim())); }
    const names = Object.values(cats).flat();
    await page.click(`[data-testid="${F.fam}cat-${chips[0]}"]`);
    const kept = await page.textContent('[data-testid=pad-sounds] .soundpad.kept .sname').catch(() => null);
    const notes = await page.$$eval('[data-testid=pad-sounds] .soundpad .snote', (b) => b.map((x) => x.textContent.trim()).filter(Boolean));
    ok(`${F.pad}: its own 8 categories + Retro + Reggae + Recorded + Lo-fi + Custom, 9 sounds each (108), original “${F.original}” in use, ${F.pitched ? 'note shown on every pad' : 'no note labels'}`,
      chips.join(',') === F.cats && Object.values(cats).every((l) => l.length === 9) && new Set(names).size === 108 && kept === F.original && (F.pitched ? notes.length === 9 : notes.length === 0),
      `${chips.join(' · ')} · kept ${kept} · notes ${notes.length}`);
    const show = (n) => page.click(`[data-testid="${F.fam}cat-${Object.keys(cats).find((c) => cats[c].includes(n))}"]`);

    const probe = names[20];
    await show(probe); await page.click(`[data-testid="sound-${probe}"]`); await sleep(80);
    const during = await pad();
    ok(`${F.pad}: single click previews without changing the song`, during.preset === null && (await page.textContent('[data-testid=sound-previewing]')).includes(`Previewing “${probe}”`), JSON.stringify(during));
    await page.keyboard.press('Escape');

    const bad = []; let quiet = 1;
    for (const n of names) {
      await show(n); await page.dblclick(`[data-testid="sound-${n}"]`); await page.waitForFunction(({ i, n }) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[i].preset === n, { i: idx, n }, { timeout: 8000 }).catch(() => {}); await sleep(40); // recorded / Lo-fi files download first
      const p = await pad(); const pk = await peak(); quiet = Math.min(quiet, pk);
      if (p.preset !== n || pk < 0.02) bad.push(`${n} (${p.preset}, peak ${pk.toFixed(3)})`);
      if (F.pitched && !cats.Recorded.includes(n) && !cats['Lo-fi'].includes(n)) { const m = await hz(); const c = 1200 * Math.log2(m.hz / noteHz(m.root)); if (Math.abs(c) > 35 || m.tune !== 0) bad.push(`${n} ${m.hz.toFixed(1)}/${noteHz(m.root).toFixed(1)} (${c.toFixed(0)}¢)`); }
    }
    const kit = await H(page, () => !!document.querySelector('[data-testid=kit-432]'));
    ok(`${F.pad}: all 108 sounds can be kept and export audibly${F.pitched ? ', each on its 432 note (±35 ¢ measured)' : ''}; kit stays “All beats at 432”`, bad.length === 0 && kit, bad.length ? 'BAD ' + bad.join(', ') : `quietest peak ${quiet.toFixed(3)}`);

    // Custom slot for this instrument
    await H(page, (i) => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[i]; p.decay = 0.123; }), idx);
    const before = await pad();
    await page.click(`[data-testid="${F.fam}cat-Custom"]`);
    await page.click('[data-testid="custom-save-0"]');
    await page.waitForSelector('[data-testid=pad-sounds] .soundpad:not(.empty) .sname');
    const savedName = await page.textContent('[data-testid=pad-sounds] .soundpad:not(.empty) .sname');
    await show(names[0]); await page.dblclick(`[data-testid="sound-${names[0]}"]`);
    await page.click(`[data-testid="${F.fam}cat-Custom"]`); await page.dblclick(`[data-testid="sound-${savedName}"]`); await sleep(60);
    const mine = await pad();
    const stored = await H(page, async (f) => (await window.__432.idb.kvGet('customSounds:v2'))[f].filter((x) => x.sound).length, F.fam);
    ok(`${F.pad}: Custom slot saves your sound and brings its settings back`, /^custom:/.test(mine.preset) && mine.decay === 0.123 && before.decay === 0.123 && stored === 1, `${savedName} · ${JSON.stringify(mine)}`);
    await page.click(`[data-testid="remove-${savedName}"]`);
    await page.waitForSelector('[data-testid="custom-save-0"]');
  }
  ok('No page errors during Stage 13', errors.length === 0, errors.slice(0, 3).join(' | '));
};
