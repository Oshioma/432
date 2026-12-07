// Stage 15 (post-release): the “Recorded” category on every drum instrument — real drums from a CC0 library
// (VCSL), fetched on first use and stored like any sample. Click previews (project unchanged), double-click keeps;
// every sound exports audibly; kicks, toms and 808s measure on their A4 = 432 Hz note in the export (±10 ¢);
// unpitched recordings show no note; the kit stays “All beats at 432”; the Reggae one-drop cross-stick is there.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FAMS = [
  { fam: 'kick', pad: 'Kick', band: [35, 160] }, { fam: 'snare', pad: 'Snare' }, { fam: 'clap', pad: 'Clap' },
  { fam: 'hat', pad: 'Closed Hat' }, { fam: 'openhat', pad: 'Open Hat' }, { fam: 'shaker', pad: 'Shaker' },
  { fam: 'tom', pad: 'Tom', band: [60, 450] }, { fam: 'bass808', pad: '808', band: [35, 200] },
];

// Lo-fi (stage 19) reuses this run: its slowed pitched hits are measured over the same part of the hit (window × 1/speed),
// within a semitone of the note they should sound
const fs = require('fs'), path = require('path');
const table = (f) => { const s = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'core', f), 'utf8'); return JSON.parse(s.slice(s.indexOf('= {') + 2, s.lastIndexOf('}') + 1)); };
const LOFI_STRETCH = (() => {
  const rec = table('recordedSounds.ts'), lo = table('lofiDrums.ts'), out = {};
  for (const [f, list] of Object.entries(lo)) for (const x of list) {
    const src = rec[f].find((r) => r.file.endsWith('/' + x.source));
    out[x.name] = src?.rootNote != null && x.rootNote != null ? Math.pow(2, (src.rootNote - x.rootNote) / 12) : 1;
  }
  return out;
})();

const run = (CAT, DIR, lofi) => async (browser) => {
  const { page, errors } = await open(browser);
  const fetched = [];
  page.on('request', (r) => { if (r.url().includes(DIR)) fetched.push(r.url()); });
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });

  let total = 0;
  for (const F of FAMS) {
    const idx = await H(page, (n) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads.findIndex((p) => p.name === n), F.pad);
    await page.locator('[data-testid^=padsel-]', { hasText: new RegExp(`^${F.pad}( ·|$)`) }).first().click();
    await page.waitForSelector(`[data-testid="${F.fam}cat-${CAT}"]`);
    await page.click(`[data-testid="${F.fam}cat-${CAT}"]`);
    const names = await page.$$eval('[data-testid=pad-sounds] .soundpad .sname', (b) => b.map((x) => x.textContent.trim()));
    const notes = await page.$$eval('[data-testid=pad-sounds] .soundpad .snote', (b) => b.map((x) => x.textContent.trim()).filter(Boolean));
    const pad = () => H(page, (i) => { const p = window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[i]; return JSON.parse(JSON.stringify(p)); }, idx);

    // preview: heard, not saved
    const before = await pad();
    await page.click(`[data-testid="sound-${names[0]}"]`);
    await page.waitForSelector('[data-testid=sound-previewing]');
    await page.waitForFunction(() => !!window.__432.engine.padPreview);
    const during = await pad();
    ok(`${F.pad}: 9 ${CAT} sounds; click previews “${names[0]}” without changing the song; ${F.band ? 'note shown on each' : 'no note labels'}`,
      names.length === 9 && JSON.stringify(during) === JSON.stringify(before) && (F.band ? notes.length === 9 : notes.length === 0), `${names.join(', ')} · notes ${notes.length}`);
    await page.keyboard.press('Escape');

    const bad = []; const rows = [];
    for (const n of names) {
      await page.dblclick(`[data-testid="sound-${n}"]`);
      await page.waitForFunction(({ i, n }) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[i].preset === n, { i: idx, n });
      const p = await pad();
      const stored = await H(page, async (id) => !!(await window.__432.idb.assetMeta(id)), p.assetId);
      const want = 432 * Math.pow(2, (p.rootNote - 69) / 12);
      const stretch = lofi ? LOFI_STRETCH[n] ?? 1 : 1;
      const mband = F.band && lofi ? [want * Math.pow(2, -1 / 12), want * Math.pow(2, 1 / 12)] : F.band ?? null;
      const m = await H(page, async ({ i, band, stretch }) => {
        const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
        const t = P.tracks.find((x) => x.kind === 'drums'); const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[i][0] = 1;
        P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
        P.tracks.forEach((x) => { x.mute = x.id !== t.id; }); P.loop.enabled = false;
        const b = await H.renderProject(P, { from: 0, to: 4, tail: 0, limiter: false });
        const d = b.getChannelData(0), sr = b.sampleRate; let peak = 0; for (const x of d) peak = Math.max(peak, Math.abs(x));
        if (!band) return { peak };
        // body pitch: strongest spectral peak in the band, 15–350 ms after the hit (the same measure the build used)
        let on = 0; while (on < d.length && Math.abs(d[on]) < 0.02 * peak) on++;
        const s0 = on + Math.round(0.015 * stretch * sr), n = Math.round(0.335 * stretch * sr), x = new Float64Array(n);
        for (let k = 0; k < n; k++) x[k] = (d[s0 + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (n - 1)));
        const mag = (f) => { const w = (2 * Math.PI * f) / sr; let re = 0, im = 0; for (let k = 0; k < n; k++) { re += x[k] * Math.cos(w * k); im -= x[k] * Math.sin(w * k); } return Math.hypot(re, im); };
        let bf = band[0], bm = -1; for (let f = band[0]; f <= band[1]; f += 0.5) { const v = mag(f); if (v > bm) { bm = v; bf = f; } }
        for (let step = 0.25; step >= 0.01; step /= 2) for (const f of [bf - step, bf + step]) { const v = mag(f); if (v > bm) { bm = v; bf = f; } }
        return { peak, hz: bf };
      }, { i: idx, band: mband, stretch });
      const cents = m.hz ? 1200 * Math.log2(m.hz / want) : 0;
      rows.push(`${n}${m.hz ? ` ${m.hz.toFixed(1)}/${want.toFixed(1)}` : ''}`);
      if (p.voice !== 'sample' || !stored || m.peak < 0.05 || (F.band && (Math.abs(cents) > 10 || !p.pitched || p.tuneCents !== 0 || p.sourceTuning !== '432'))) bad.push(`${n} (peak ${m.peak.toFixed(3)}${m.hz ? `, ${cents.toFixed(1)} ¢` : ''}, stored ${stored})`);
      total++;
    }
    const kit = await H(page, () => !!document.querySelector('[data-testid=kit-432]'));
    ok(`${F.pad}: all 9 ${CAT} sounds load, can be kept and export audibly${F.band ? ', each on its 432 note (±10 ¢ measured in the export)' : ''}; kit stays “All beats at 432”`,
      bad.length === 0 && kit, bad.length ? 'BAD ' + bad.join(', ') : rows.join(', '));
  }
  const uniq = new Set(fetched);
  ok(`Each ${CAT} file is downloaded once (72 files), then played from this device`, total === 72 && uniq.size === 72 && fetched.length === 72, `${fetched.length} requests, ${uniq.size} files`);
  ok(`No page errors during the ${CAT} drums stage`, errors.length === 0, errors.slice(0, 3).join(' | '));
};
stages[15] = run('Recorded', '/samples/recorded/', false);
stages[19] = run('Lo-fi', '/samples/lofi-drums/', true);
