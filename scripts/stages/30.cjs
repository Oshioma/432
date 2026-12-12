// Stage 30 (post-release; BUILD_PROGRESS Stage 33): the Bells instrument — “+ Bells” adds a track that browses 172
// bells and gongs in 8 categories (Recorded Bells, Ancient Bells, Temples & Towers, World Bells, Recorded Gongs,
// World Gongs, Struck Metal, Dream Bells). Modelled bells ring at their real partial ratios on the 432 grid, the
// opera gong bends, the rubbed bowl blooms, big bells keep ringing; recorded gongs and chimes load and play on 432.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const C4 = 432 * 2 ** (-9 / 12); // 256.87 Hz

stages[30] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);

  await page.click('[data-testid=add-bells]');
  await page.waitForSelector('[data-testid=synth-sounds]');
  const tr = await H(page, () => { const p = window.__432.getProject(); const t = p.tracks[p.tracks.length - 1]; return { name: t.name, role: t.synth.role, preset: t.synth.preset, fam: document.querySelector('[data-testid=synth-family]').value }; });
  const cats = await page.$$eval('[data-testid^="bellscat-"]', (b) => b.map((x) => x.dataset.testid.slice(9)));
  const counts = {};
  for (const c of cats.filter((c) => c !== 'Custom')) {
    await page.click(`[data-testid="bellscat-${c}"]`);
    counts[c] = await page.$$eval('.soundpads .soundpad:not(.empty)', (b) => b.length);
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  ok('“+ Bells” adds a Bells track on the tower bell; it browses 18 categories (3 with gongs) — 172 bells and gongs',
    tr.name === 'Bells' && tr.role === 'bells' && tr.preset === 'Carillon' && tr.fam === 'bells' && Object.keys(counts).length === 18 && total === 172
      && Object.keys(counts).filter((c) => /Gong/.test(c)).length === 3 && Object.values(counts).every((n) => n === 9 || n === 10), JSON.stringify({ tr, counts }));

  // render the Bells track's own sound (one note) in the app's export
  const render = (pitch = 60, secs = 3) => H(page, async ({ pitch, secs }) => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.synth?.role === 'bells');
    P.clips = [{ id: 'c', type: 'midi', trackId: t.id, start: 0, length: 4, name: 'c', notes: [{ id: 'n', pitch, start: 0, length: 2, velocity: 110 }] }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.soundFx = []; x.fx = { ...(x.fx || {}), sendReverb: 0, sendDelay: 0 }; }); P.loop.enabled = false; P.bpm = 120;
    const b = await H.renderProject(P, { from: 0, to: 4, tail: 1, limiter: false });
    const d = b.getChannelData(0);
    return { sr: b.sampleRate, d: Array.from(d.subarray(0, Math.round(secs * b.sampleRate))) };
  }, { pitch, secs });
  const rms = (d, a, b, sr) => { let s = 0, n = 0; for (let k = Math.round(a * sr); k < Math.min(d.length, Math.round(b * sr)); k++) { s += d[k] * d[k]; n++; } return Math.sqrt(s / Math.max(1, n)); };
  const peakHz = (d, sr, a, b, lo, hi) => {
    const s0 = Math.round(a * sr), n = Math.round((b - a) * sr), x = new Float64Array(n);
    for (let k = 0; k < n; k++) x[k] = (d[s0 + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (n - 1)));
    const mag = (f) => { const w = (2 * Math.PI * f) / sr; let re = 0, im = 0; for (let k = 0; k < n; k += 2) { re += x[k] * Math.cos(w * k); im -= x[k] * Math.sin(w * k); } return Math.hypot(re, im); };
    let best = lo, bm = 0;
    for (let f = lo; f <= hi; f += 0.5) { const m = mag(f); if (m > bm) { bm = m; best = f; } }
    for (let f = best - 0.5; f <= best + 0.5; f += 0.02) { const m = mag(f); if (m > bm) { bm = m; best = f; } }
    return best;
  };
  const cents = (f, ref) => 1200 * Math.log2(f / ref);
  const keep = async (cat, name) => {
    await page.click(`[data-testid="bellscat-${cat}"]`);
    await page.dblclick(`[data-testid="sound-${name}"]`);
    await page.waitForFunction((n) => window.__432.getProject().tracks.some((t) => t.synth?.role === 'bells' && t.synth.preset === n), name);
  };

  // Carillon at C4: the nominal (2 × the strike note) and the minor-third tierce (1.19) are there, on the 432 grid
  const car = await render(60);
  const nom = peakHz(car.d, car.sr, 0.1, 0.6, 2 * C4 - 15, 2 * C4 + 15);
  const tierce = peakHz(car.d, car.sr, 0.1, 0.6, 1.19 * C4 - 8, 1.19 * C4 + 8);
  ok('Carillon at C4 rings its nominal on the 432 grid (2 × 256.87 Hz) with the minor-third tierce; still ringing after 2 s',
    Math.abs(cents(nom, 2 * C4)) < 3 && Math.abs(cents(tierce, 1.19 * C4)) < 5 && rms(car.d, 2.2, 2.8, car.sr) > 0.05 * rms(car.d, 0, 0.3, car.sr),
    `nominal ${nom.toFixed(2)} Hz (${cents(nom, 2 * C4).toFixed(1)} ¢) · tierce ${tierce.toFixed(2)} Hz · tail ${(rms(car.d, 2.2, 2.8, car.sr) / rms(car.d, 0, 0.3, car.sr)).toFixed(3)}`);

  await keep('World Gongs', 'Opera Gong Rising');
  const og = await render(60);
  const early = peakHz(og.d, og.sr, 0.0, 0.08, 200, 340), late = peakHz(og.d, og.sr, 0.4, 0.9, 200, 340);
  ok('Opera Gong Rising starts on C4 and its pitch climbs about 280 ¢ after the hit', Math.abs(cents(late, C4 * 2 ** (280 / 1200))) < 15 && cents(late, early) > 150,
    `${early.toFixed(1)} Hz → ${late.toFixed(1)} Hz`);

  await keep('Ancient Bells', 'Rubbed Bowl');
  const bowl = await render(60);
  ok('Rubbed Bowl blooms (quiet at the start, singing a second later)', rms(bowl.d, 0, 0.1, bowl.sr) < 0.3 * rms(bowl.d, 1.2, 1.5, bowl.sr),
    `${rms(bowl.d, 0, 0.1, bowl.sr).toFixed(4)} → ${rms(bowl.d, 1.2, 1.5, bowl.sr).toFixed(4)}`);

  // recorded: the Great Gong plays its real recording on D4, its main partial on 432's D3 (144.16 Hz)
  await keep('Recorded Gongs', 'Great Gong');
  let gong = await render(62);
  for (let i = 0; i < 10 && rms(gong.d, 0.2, 1.2, gong.sr) < 1e-3; i++) { await page.waitForTimeout(500); gong = await render(62); }
  // a big gong's pitch rises as it rings (its strike tone, then a glide upward): the strike is what sits on the grid
  const gHz = peakHz(gong.d, gong.sr, 0.06, 0.5, 125, 165), gLate = peakHz(gong.d, gong.sr, 0.6, 2.5, 125, 165);
  await keep('Recorded Bells', 'Orchestra Chimes');
  let ch = await render(72);
  for (let i = 0; i < 10 && rms(ch.d, 0.1, 1, ch.sr) < 1e-3; i++) { await page.waitForTimeout(500); ch = await render(72); }
  ok('Recorded gongs and chimes load and play; the Great Gong strikes on 432’s D3 (144.16 Hz), then its pitch glides up as real big gongs do',
    rms(gong.d, 0.2, 1.2, gong.sr) > 1e-3 && rms(ch.d, 0.1, 1, ch.sr) > 1e-3 && Math.abs(cents(gHz, 144.16)) < 6 && gLate > gHz, `gong strike ${gHz.toFixed(2)} Hz (${cents(gHz, 144.16).toFixed(1)} ¢), then glides up to ${gLate.toFixed(2)} Hz`);

  // every modelled bell renders without blowing up (finite, not silent, no runaway level)
  const all = await H(page, async () => {
    const H = window.__432; const out = [];
    const P0 = JSON.parse(JSON.stringify(H.getProject()));
    const t0 = P0.tracks.find((x) => x.synth?.role === 'bells');
    for (const s of H.bellSounds()) {
      if (s.params.sample) continue;
      const P = JSON.parse(JSON.stringify(P0)); const t = P.tracks.find((x) => x.id === t0.id);
      t.synth = s.params;
      P.clips = [{ id: 'c', type: 'midi', trackId: t.id, start: 0, length: 4, name: 'c', notes: [{ id: 'n', pitch: 60, start: 0, length: 1, velocity: 127 }] }];
      P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.soundFx = []; }); P.loop.enabled = false; P.bpm = 120;
      const b = await H.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
      const d = b.getChannelData(0); let pk = 0, bad = false;
      for (let k = 0; k < d.length; k++) { const v = Math.abs(d[k]); if (!Number.isFinite(v)) bad = true; if (v > pk) pk = v; }
      out.push({ name: s.name, pk, bad });
    }
    return out;
  });
  const off = all.filter((x) => x.bad || x.pk < 0.01 || x.pk > 1.5);
  ok('All 145 modelled bells and gongs render: audible, finite, none runaway loud', all.length === 145 && off.length === 0, JSON.stringify(off.length ? off : all.map((x) => x.pk.toFixed(2)).join(' ')));

  // kept after a refresh
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks.length);
  const after = await H(page, () => window.__432.getProject().tracks.find((t) => t.synth?.role === 'bells')?.synth.preset);
  ok('The Bells track and its sound survive a refresh', after === 'Orchestra Chimes', after);
  ok('No page errors during Stage 30', errors.length === 0, errors.slice(0, 3).join(' | '));
};
