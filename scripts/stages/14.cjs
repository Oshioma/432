// Stage 14 (post-release): Retro + Reggae on every drum instrument (checked by stages 9, 11–13), the Reggae kit, and the
// Bass / Keys / Pad sound browser: 8 own categories + Retro + Reggae + Custom, 9 sounds each (90 per library),
// click previews without changing the song, double-click keeps, every sound renders audibly, every bass plays its
// 432 note (measured, octave-equivalent), Custom slot per library keeps the knob settings, library switch.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LIBS = [
  { fam: 'synthbass', track: 'Bass', original: 'Deep Bass', cats: 'Sub Bass,Analog Bass,Pluck & Pick,Acid Line,Funk Bass,Growl,FM Bass,House Bass,Modern Bass,Retro,Reggae,Recorded,Custom', notes: [33] },
  { fam: 'keys', track: 'Keys', original: 'Soft Keys', cats: 'Soft Keys,Electric Piano,Organ,Bells,Mallets,Clav & Funk,Stabs,Leads,Synthwave,Retro,Reggae,Recorded,Lo-fi,Custom', notes: [57, 60, 64] },
  { fam: 'synthpad', track: 'Keys', original: null, cats: 'Warm Pads,Strings,Air & Choir,Dark Pads,Bright Pads,Evolving,Glass,Drones,Cinematic,Retro,Reggae,Recorded,Lo-fi,Custom', notes: [57, 60, 64] },
];

stages[14] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(d.defaultValue()) : d.accept()));
  await page.waitForFunction(() => window.__432?.getProject()?.tracks.some((t) => t.name === 'Bass'));

  // ---- Reggae kit
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
  await page.selectOption('[data-testid=kit-select]', 'Reggae');
  await sleep(150);
  const kit = await H(page, () => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads.map((p) => `${p.name}=${p.preset}`).join(', '));
  const badge = await H(page, () => !!document.querySelector('[data-testid=kit-432]'));
  ok('Reggae kit: every pad set to a Reggae sound, kit stays “All beats at 432”',
    kit === 'Kick=One Drop, Snare=Cross Stick, Clap=Skank Clap, Closed Hat=Steppers Hat, Open Hat=Flying Hat, Shaker=Nyah Shaker, Tom=Funde, 808=Dub Sub' && badge, kit);

  for (const L of LIBS) {
    const tid = await H(page, (n) => window.__432.getProject().tracks.find((x) => x.name === n).id, L.track);
    await H(page, (id) => window.__432.ui.set({ selectedTrackId: id, editorTab: 'instrument' }), tid);
    await page.waitForSelector('[data-testid=synth-sounds]');
    if (L.fam === 'synthpad') { // switch the Keys track to the Pad library
      await page.selectOption('[data-testid=synth-family]', 'synthpad');
      await page.waitForSelector('[data-testid="synthpadcat-Warm Pads"]');
    }
    const synth = () => H(page, (id) => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.id === id).synth)), tid);
    const render = (notes) => H(page, async ({ id, notes }) => {
      const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
      P.clips = [{ id: 'c', type: 'midi', trackId: id, start: 0, length: 4, name: 'c', notes: notes.map((n, i) => ({ id: 'n' + i, pitch: n, start: 0, length: 2, velocity: 100 })) }];
      P.tracks.forEach((x) => { x.mute = x.id !== id; x.solo = false; }); P.loop.enabled = false;
      const b = await H.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
      const d = b.getChannelData(0), sr = b.sampleRate; let m = 0; for (const x of d) m = Math.max(m, Math.abs(x));
      // pitch of the note (single notes only): autocorrelation 25–400 Hz over 0.03–0.15 s (short plucks included)
      let hz = null;
      if (notes.length === 1) {
        let on = 0; while (on < d.length && Math.abs(d[on]) < 1e-4) on++;
        const s0 = on + Math.round(0.03 * sr), n = Math.round(0.12 * sr), lo = Math.floor(sr / 400), hi = Math.ceil(sr / 25);
        const x = d.subarray(s0, s0 + n + hi); let best = 0, bestR = -1; const r = [];
        for (let lag = lo; lag <= hi; lag++) { let a = 0, e1 = 0, e2 = 0; for (let q = 0; q < n; q++) { a += x[q] * x[q + lag]; e1 += x[q] * x[q]; e2 += x[q + lag] * x[q + lag]; } r[lag] = a / Math.sqrt(e1 * e2 + 1e-12); if (r[lag] > bestR) { bestR = r[lag]; best = lag; } }
        for (let lag = lo + 1; lag < best; lag++) if (r[lag] >= 0.97 * bestR && r[lag] >= r[lag - 1] && r[lag] >= (r[lag + 1] ?? -1)) { best = lag; break; }
        hz = sr / best;
      }
      return { peak: m, hz };
    }, { id: tid, notes });

    const chips = await page.$$eval('[data-testid=synth-sounds] .soundcats .chip', (b) => b.map((x) => x.textContent.replace('✓', '').trim()));
    const cats = {};
    for (const c of chips.slice(0, -1).filter((c) => c !== 'Recorded' && c !== 'Lo-fi')) { /* Recorded: stage 16 */ await page.click(`[data-testid="${L.fam}cat-${c}"]`); cats[c] = await page.$$eval('[data-testid=synth-sounds] .soundpad .sname', (b) => b.map((x) => x.textContent.trim())); }
    const names = Object.values(cats).flat();
    const keptBefore = await page.textContent('[data-testid=synth-sounds] .soundpad.kept .sname').catch(() => null);
    if (L.original) await page.click(`[data-testid="${L.fam}cat-${Object.keys(cats).find((c) => cats[c].includes(L.original))}"]`);
    const kept = L.original ? await page.textContent('[data-testid=synth-sounds] .soundpad.kept .sname').catch(() => null) : null;
    ok(`${L.track === 'Keys' && L.fam === 'synthpad' ? 'Pad' : L.track}: 9 categories + Retro + Reggae (+ Recorded, stage 16) + Custom, 9 sounds each plus the new ones (Modern Bass 7, Synthwave 7, Cinematic 6)${L.original ? `, “${L.original}” shown in use` : ''}`,
      chips.join(',') === L.cats && Object.entries(cats).every(([c, l]) => l.length === ({ 'Modern Bass': 7, Synthwave: 7, Cinematic: 6 }[c] ?? 9)) && new Set(names).size === 90 + ({ synthbass: 7, keys: 7, synthpad: 6 }[L.fam]) && kept === L.original,
      `${chips.join(' · ')} · kept ${kept ?? keptBefore}`);
    const show = (n) => page.click(`[data-testid="${L.fam}cat-${Object.keys(cats).find((c) => cats[c].includes(n))}"]`);

    // single click = preview (the project doesn't change)
    const before = await synth();
    const probe = cats.Reggae[0];
    await show(probe); await page.click(`[data-testid="sound-${probe}"]`); await sleep(80);
    const during = await synth();
    const pvText = await page.textContent('[data-testid=sound-previewing]');
    const pvEngine = await H(page, () => window.__432.engine?.synthPreview?.synth?.preset ?? null);
    ok(`${L.fam}: single click previews “${probe}” without changing the song`, JSON.stringify(during) === JSON.stringify(before) && pvText.includes(`Previewing “${probe}”`) && (pvEngine === null || pvEngine === probe), `${pvText} · engine ${pvEngine}`);
    await page.keyboard.press('Escape');

    // double click = keep; every sound renders audibly; basses on their 432 note
    const bad = []; let quiet = 1; const noteHz = (m) => 432 * Math.pow(2, (m - 69) / 12);
    for (const n of names) {
      await show(n); await page.dblclick(`[data-testid="sound-${n}"]`); await sleep(30);
      const s = await synth();
      const r = await render(L.notes); quiet = Math.min(quiet, r.peak);
      if (s.preset !== n || s.role !== L.fam || r.peak < 0.02) bad.push(`${n} (${s.preset}/${s.role}, peak ${r.peak.toFixed(3)})`);
      if (r.hz) { const c = 1200 * Math.log2(r.hz / noteHz(L.notes[0])); const off = Math.abs(((c % 1200) + 1800) % 1200 - 600); if (off > 35) bad.push(`${n} ${r.hz.toFixed(1)} Hz (${off.toFixed(0)}¢ off A)`); }
    }
    ok(`${L.fam}: all 90 sounds can be kept and render audibly${L.notes.length === 1 ? ', each playing its 432 note (±35 ¢, any octave)' : ''}`, bad.length === 0, bad.length ? 'BAD ' + bad.join(', ') : `quietest peak ${quiet.toFixed(3)}`);

    // Custom slot keeps the knob settings
    await H(page, (id) => window.__432.commit((d) => { d.tracks.find((x) => x.id === id).synth.cutoff = 1234; }), tid);
    await page.click(`[data-testid="${L.fam}cat-Custom"]`);
    await page.click('[data-testid="custom-save-0"]');
    await page.waitForSelector('[data-testid=synth-sounds] .soundpad:not(.empty) .sname');
    const savedName = await page.textContent('[data-testid=synth-sounds] .soundpad:not(.empty) .sname');
    await show(names[0]); await page.dblclick(`[data-testid="sound-${names[0]}"]`);
    await page.click(`[data-testid="${L.fam}cat-Custom"]`); await page.dblclick(`[data-testid="sound-${savedName}"]`); await sleep(60);
    const mine = await synth();
    const stored = await H(page, async (f) => (await window.__432.idb.kvGet('customSounds:v2'))[f].filter((x) => x.sound).length, L.fam);
    ok(`${L.fam}: Custom slot saves your sound with its knob settings and brings it back`, /^custom:/.test(mine.preset) && mine.cutoff === 1234 && mine.role === L.fam && stored === 1, `${savedName} · cutoff ${mine.cutoff}`);
    await page.click(`[data-testid="remove-${savedName}"]`);
    await page.waitForSelector('[data-testid="custom-save-0"]');
  }
  ok('No page errors during Stage 14', errors.length === 0, errors.slice(0, 3).join(' | '));
};
