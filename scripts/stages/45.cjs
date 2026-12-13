// Stage 45 (BUILD_PROGRESS Stage 59): mixed kits — Glued Mix (electronic), Glued Mix Studio (recorded) and Glued Mix
// Acoustic. Each comes with drive on the kick, reverb on the snare only, a high-pass on the hats, and sets the drum
// track's compressor as gentle glue — only if that compressor is untouched. Checked in the kit data, the export and the UI.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const KITS = ['Glued Mix', 'Glued Mix Studio', 'Glued Mix Acoustic'];

stages[45] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const drums = () => H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'drums'))));
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'clip', drumFx: false, drumAdjust: false }); });

  // ---- the kits' own mix
  const mix = await H(page, (KITS) => KITS.map((k) => [k, window.__432.DRUM_KITS[k]().map((p) => `${p.name}:${(p.fx ?? []).map((f) => `${f.type}/${f.preset}${f.type === 'tone' ? '/' + f.params.mode : ''}`).join('+') || '-'}`)]), KITS);
  const rule = (list) => list.every((s) => {
    const [name, fx] = s.split(':');
    if (/kick/i.test(name)) return fx === 'drive/Hot';
    if (/snare/i.test(name)) return fx === 'space/Plate';
    if (/hat/i.test(name)) return fx === 'tone/Thin/1';
    return fx === '-';
  }) && list.filter((s) => s.includes('space/')).length === 1 && list.filter((s) => /hat/i.test(s)).length === 2;
  ok('Each Glued Mix kit: Drive on the kick, Reverb (Plate) on the snare and nowhere else, a high-pass on both hats, nothing else',
    mix.length === 3 && mix.every(([, l]) => rule(l)), mix.map(([k, l]) => `${k}: ${l.join(' ')}`).join(' | '));

  // ---- choose Glued Mix: pads + track compressor
  const options = await page.$$eval('[data-testid=kit-select] option', (o) => o.map((x) => x.value));
  const before = (await drums()).fx.comp;
  await page.selectOption('[data-testid=kit-select]', 'Glued Mix');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Glued Mix');
  let t = await drums();
  const toast1 = (await page.locator('.toast', { hasText: 'compressor is now on' }).allTextContents()).join(' ');
  const kitEdited = await H(page, () => window.__432.isKitEdited(window.__432.getProject().tracks.find((x) => x.kind === 'drums')));
  ok('Choosing Glued Mix puts in its drums with their effects, switches the track compressor on as gentle glue (2:1, 30 ms attack) and says so; the kit is not “edited”',
    KITS.every((k) => options.includes(k)) && !before.on && t.fx.comp.on && t.fx.comp.ratio === 2 && t.fx.comp.attack === 0.03 && t.drums.pads[0].fx?.[0]?.type === 'drive' && /compressor is now on/.test(toast1) && !kitEdited,
    `comp ${JSON.stringify(t.fx.comp)} · toast “${toast1.trim()}” · edited ${kitEdited}`);
  await H(page, () => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name !== 'Glued Mix');
  t = await drums();
  ok('Ctrl+Z puts back the kit and the compressor as they were', JSON.stringify(t.fx.comp) === JSON.stringify(before), JSON.stringify(t.fx.comp));

  // ---- a compressor you set yourself is kept
  await H(page, () => window.__432.commit((d) => { const t = d.tracks.find((x) => x.kind === 'drums'); t.fx.comp = { ...t.fx.comp, on: true, ratio: 8, threshold: -30 }; }));
  await H(page, () => window.__432.C.setDrumKit(window.__432.getProject().tracks.find((x) => x.kind === 'drums').id, 'Glued Mix Acoustic'));
  t = await drums();
  const toast2 = await page.locator('text=your own compressor settings').count();
  ok('With your own compressor settings, Glued Mix Acoustic brings its drums and effects but leaves your compressor alone (and says so)',
    t.drums.kit.name === 'Glued Mix Acoustic' && t.fx.comp.ratio === 8 && t.fx.comp.threshold === -30 && t.drums.pads.some((p) => p.name === 'Open Hat' && p.fx?.[0]?.type === 'tone') && toast2 > 0,
    `comp ratio ${t.fx.comp.ratio} · toast ${toast2}`);

  // ---- Glued Mix Studio (recorded): loads, glue goes on (compressor back to untouched first); switching between glued kits keeps it
  await H(page, () => window.__432.commit((d) => { const t = d.tracks.find((x) => x.kind === 'drums'); t.fx.comp = { on: false, threshold: -18, ratio: 3, attack: 0.01, release: 0.2, makeup: 0 }; }));
  await H(page, () => window.__432.C.setDrumKit(window.__432.getProject().tracks.find((x) => x.kind === 'drums').id, 'Glued Mix Studio'));
  t = await drums();
  const studioOk = t.drums.kit.name === 'Glued Mix Studio' && t.drums.pads.some((p) => p.voice === 'sample' || p.assetId) && t.fx.comp.on && t.fx.comp.ratio === 2;
  await H(page, () => window.__432.C.setDrumKit(window.__432.getProject().tracks.find((x) => x.kind === 'drums').id, 'Glued Mix'));
  t = await drums();
  ok('Glued Mix Studio loads its recordings with the same mix and glue; moving to another Glued Mix kit keeps the glue',
    studioOk && t.drums.kit.name === 'Glued Mix' && t.fx.comp.on && t.fx.comp.ratio === 2, `studio ${studioOk} · now ${t.drums.kit.name} comp ${t.fx.comp.ratio}`);

  // ---- in the export: snare gets a reverb tail, kick doesn't; hats lose their lows
  const render = (kit, i) => H(page, async ({ kit, i }) => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'drums'); t.drums.pads = H.DRUM_KITS[kit](); t.fx.comp.on = false;
    const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[i][0] = 1;
    P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.fx = { ...(x.fx || {}), sendReverb: 0, sendDelay: 0 }; }); P.loop.enabled = false; P.bpm = 120;
    const b = await H.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
    return Array.from(b.getChannelData(0).subarray(0, Math.round(1.5 * b.sampleRate)));
  }, { kit, i });
  const sr = await H(page, () => window.__432.engine.ctx?.sampleRate ?? 48000);
  const rms = (d, a, b) => { let s = 0, n = 0; for (let k = Math.round(a * sr); k < Math.min(d.length, Math.round(b * sr)); k++) { s += d[k] * d[k]; n++; } return Math.sqrt(s / Math.max(1, n)); };
  const low = (d) => { const y = [0, 0, 0, 0]; let s = 0; const a = 1 - Math.exp(-2 * Math.PI * 200 / sr); for (let k = 0; k < Math.round(0.3 * sr); k++) { let x = d[k]; for (let j = 0; j < 4; j++) { y[j] += a * (x - y[j]); x = y[j]; } s += x * x; } return Math.sqrt(s); }; // 4-pole low-pass at 200 Hz
  const all = (d) => { let s = 0; for (let k = 0; k < Math.round(0.3 * sr); k++) s += d[k] * d[k]; return Math.sqrt(s); };
  const ix = await H(page, () => { const p = window.__432.DRUM_KITS['Glued Mix'](); return { kick: p.findIndex((x) => /kick/i.test(x.name)), snare: p.findIndex((x) => /snare/i.test(x.name)), hat: p.findIndex((x) => /closed/i.test(x.name)) }; });
  const [sE, sG, kE, kG, hE, hG] = [await render('Electronic', ix.snare), await render('Glued Mix', ix.snare), await render('Electronic', ix.kick), await render('Glued Mix', ix.kick), await render('Recorded Studio', ix.hat), await render('Glued Mix Studio', ix.hat)]; // recorded hats have real low end to take out
  const tailS = rms(sG, 0.5, 1.2) / Math.max(1e-9, rms(sE, 0.5, 1.2));
  const crest = (d) => { let m = 0; for (const v of d.slice(0, Math.round(0.3 * sr))) m = Math.max(m, Math.abs(v)); return m / Math.max(1e-9, rms(d, 0, 0.3)); };
  const hatLow = (low(hG) / all(hG)) / Math.max(1e-9, low(hE) / all(hE));
  ok('In the export the snare rings on (reverb), the kick is driven (flatter peaks) with no reverb tail, the hats lose their low end',
    tailS > 3 && crest(kG) < crest(kE) && rms(kG, 1.0, 1.4) <= rms(kE, 1.0, 1.4) * 1.5 + 1e-6 && hatLow < 0.5,
    `snare tail ×${tailS.toFixed(1)} · kick crest ${crest(kE).toFixed(2)} → ${crest(kG).toFixed(2)} · hat low share ×${hatLow.toFixed(2)}`);

  // ---- switching to a recorded kit while the song plays: its recordings load in the background and are heard
  // without stopping (they used to stay silent until stop + play)
  const { page: p2, errors: e2 } = await open(browser);
  await H(p2, () => { const H = window.__432; const p = H.getProject(); const t = p.tracks.find((x) => x.kind === 'drums'); const c = p.clips.find((x) => x.trackId === t.id);
    H.ui.set({ selectedTrackId: t.id, selectedClipIds: c ? [c.id] : [], editorTab: 'clip' }); H.commit((d) => { d.tracks.forEach((x) => { x.mute = x.kind !== 'drums'; }); d.loop.enabled = true; }); });
  await p2.waitForSelector('[data-testid=kit-select]');
  const meter = (ms) => H(p2, async (ms) => { const e = window.__432.engine; let m = 0; for (let i = 0; i < ms / 50; i++) { const a = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(a); for (const v of a) m = Math.max(m, Math.abs(v)); await new Promise((r) => setTimeout(r, 50)); } return m; }, ms);
  await p2.click('[data-testid=padsel-0]');
  await p2.keyboard.press('Space'); await p2.waitForTimeout(300);
  const lvl1 = await meter(1200);
  await p2.selectOption('[data-testid=kit-select]', 'Glued Mix Studio');
  await p2.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Glued Mix Studio', null, { timeout: 60000 });
  await p2.waitForTimeout(800);
  const lvl2 = await meter(2500), still = await H(p2, () => window.__432.ui.get().playing);
  await p2.keyboard.press('Space');
  ok('Choosing Glued Mix Studio while the song plays: its recordings are heard straight away, without stopping',
    lvl1 > 0.1 && lvl2 > 0.1 && still && e2.length === 0, `level ${lvl1.toFixed(2)} → ${lvl2.toFixed(2)} · playing ${still} ${e2.join(' | ')}`);
  await p2.context().close();

  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
