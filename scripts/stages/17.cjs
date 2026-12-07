// Stage 17 (post-release): recorded drum kits — the Kit menu offers four kits made of real recordings (CC0, VCSL).
// Choosing one downloads its 8 files once, sets every pad to its recording, credits the source, keeps the kit
// “All beats at 432”, and a beat with every pad renders audibly; choosing it again downloads nothing.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

const KITS = ['Recorded Studio', 'Recorded Orchestra', 'Recorded Hand Drums', 'Recorded Roots Reggae', 'Lo-fi Tape'];

stages[17] = async (browser) => {
  const { page, errors } = await open(browser);
  const fetched = [];
  page.on('request', (r) => { if (/\/samples\/(recorded|lofi-drums)\//.test(r.url())) fetched.push(r.url()); });
  await page.waitForFunction(() => window.__432?.getProject()?.tracks.some((t) => t.kind === 'drums'));
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
  const options = await page.$$eval('[data-testid=kit-select] option', (o) => o.map((x) => x.textContent));
  ok('Kit menu lists the four recorded kits and Lo-fi Tape', KITS.every((k) => options.includes(k)), options.join(', '));

  for (const kit of KITS) {
    const before = fetched.length;
    await page.selectOption('[data-testid=kit-select]', kit);
    await page.waitForFunction((k) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === k, kit);
    const st = await H(page, async () => {
      const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums');
      const pads = t.drums.pads.slice(0, 8);
      const stored = (await Promise.all(pads.map((p) => H.idb.assetMeta(p.assetId)))).every(Boolean);
      // one bar: every pad on its own 16th, rendered like an export
      const P = JSON.parse(JSON.stringify(H.getProject()));
      const tt = P.tracks.find((x) => x.id === t.id);
      const steps = tt.drums.pads.map((_, i) => Array.from({ length: 16 }, (_, s) => (i < 8 && s === i * 2 ? 1 : 0)));
      P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
      P.tracks.forEach((x) => { x.mute = x.id !== t.id; }); P.loop.enabled = false;
      const b = await H.renderProject(P, { from: 0, to: 4, tail: 0, limiter: false });
      const d = b.getChannelData(0), sr = b.sampleRate, step = (60 / P.bpm / 4) * sr;
      const peaks = pads.map((_, i) => { let m = 0; for (let k = Math.round(i * 2 * step); k < Math.round((i * 2 + 1) * step); k++) m = Math.max(m, Math.abs(d[k] ?? 0)); return m; });
      return { voices: pads.map((p) => p.voice).join(','), presets: pads.map((p) => p.preset).join(', '), stored, peaks, kit: t.drums.kit };
    });
    const badge = await H(page, () => !!document.querySelector('[data-testid=kit-432]'));
    const prov = await page.locator('[data-testid=kit-provenance]').innerText();
    const sel = await page.$eval('[data-testid=kit-select]', (s) => s.value);
    ok(`${kit}: 8 real recordings on the pads, downloaded once (${fetched.length - before} files), every pad audible, credited, “All beats at 432”`,
      st.voices === Array(8).fill('sample').join(',') && st.stored && st.peaks.every((x) => x > 0.02) && fetched.length - before <= 8 && badge && sel === kit && /CC0/.test(prov),
      `${st.presets} · quietest ${Math.min(...st.peaks).toFixed(3)} · ${prov}`);
  }
  const n = fetched.length;
  await page.selectOption('[data-testid=kit-select]', 'Electronic');
  await page.selectOption('[data-testid=kit-select]', KITS[0]);
  await page.waitForFunction((k) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === k, KITS[0]);
  ok('Choosing a recorded kit again downloads nothing (played from this device)', fetched.length === n && new Set(fetched).size === fetched.length, `${fetched.length} downloads in all`);
  ok('No page errors during Stage 17', errors.length === 0, errors.slice(0, 3).join(' | '));
};
