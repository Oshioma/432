// Stage 16 (post-release): the “Recorded” category in the Bass, Keys and Pad libraries — real CC0 instruments (VCSL),
// multisampled (a zone every 2 semitones where the library has one), fetched on first click and stored like any sample.
// Click previews (song unchanged, its notes fetched), double-click keeps; every instrument renders on its A4 = 432 Hz
// notes (lowest zone, between two zones, highest zone; ±10 ¢ measured in the export); sustaining instruments keep
// sounding past the 4 s recordings (seamless loop); a recorded sound saves to Custom with its zones; each file is
// downloaded once.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LIBS = [{ fam: 'synthbass', track: 'Bass', label: 'Bass', count: 12 }, { fam: 'keys', track: 'Keys', label: 'Keys', count: 16 }, { fam: 'synthpad', track: 'Keys', label: 'Pad', count: 13 }];

stages[16] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(d.defaultValue()) : d.accept()));
  const fetched = [];
  page.on('request', (r) => { if (r.url().includes('/samples/recorded-keys/')) fetched.push(r.url()); });
  await page.waitForFunction(() => window.__432?.getProject()?.tracks.some((t) => t.name === 'Bass'));
  let zonesTotal = 0;
  const allIds = new Set();

  for (const L of LIBS) {
    const tid = await H(page, (n) => window.__432.getProject().tracks.find((x) => x.name === n).id, L.track);
    await H(page, (id) => window.__432.ui.set({ selectedTrackId: id, editorTab: 'instrument' }), tid);
    await page.waitForSelector('[data-testid=synth-sounds]');
    if (L.fam === 'synthpad') { // the Keys track browses the Pad library
      await page.selectOption('[data-testid=synth-family]', 'synthpad');
      await page.waitForSelector('[data-testid="synthpadcat-Recorded"]');
    }
    const synth = () => H(page, (id) => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.id === id).synth)), tid);
    const chips = await page.$$eval('[data-testid=synth-sounds] .soundcats .chip', (b) => b.map((x) => x.textContent.replace('✓', '').trim()));
    await page.click(`[data-testid="${L.fam}cat-Recorded"]`);
    const names = await page.$$eval('[data-testid=synth-sounds] .soundpad .sname', (b) => b.map((x) => x.textContent.trim()));

    // preview: fetched and heard, song unchanged
    const before = await synth();
    await page.click(`[data-testid="sound-${names[0]}"]`);
    await page.waitForFunction((n) => window.__432.engine?.synthPreview?.synth?.preset === n, names[0]);
    await page.waitForFunction(() => { const s = window.__432.engine.synthPreview?.synth; return s && s.sample.zones.every((z) => window.__432.engine.buffers?.has?.(z.assetId) ?? true); });
    const during = await synth();
    ok(`${L.label}: “Recorded” chip after Reggae (${names.length} instruments); click previews “${names[0]}” without changing the song`,
      chips.slice(-3).join(',') === (L.fam === 'synthbass' ? 'Reggae,Recorded,Custom' : 'Recorded,Lo-fi,Custom') && names.length === L.count && JSON.stringify(before) === JSON.stringify(during), names.join(', '));
    await page.keyboard.press('Escape');

    for (const cat of L.fam === 'synthbass' ? ['Recorded'] : ['Recorded', 'Lo-fi']) {
    await page.click(`[data-testid="${L.fam}cat-${cat}"]`);
    const catNames = cat === 'Recorded' ? names : await page.$$eval('[data-testid=synth-sounds] .soundpad .sname', (b) => b.map((x) => x.textContent.trim()));
    const bad = [], rows = [], loops = [];
    for (const n of catNames) {
      await page.dblclick(`[data-testid="sound-${n}"]`);
      await page.waitForFunction(({ id, n }) => window.__432.getProject().tracks.find((x) => x.id === id).synth.preset === n, { id: tid, n });
      const s = await synth();
      const zones = s.sample.zones;
      zonesTotal += zones.length;
      zones.forEach((z) => allIds.add(z.assetId));
      const stored = await H(page, async (ids) => (await Promise.all(ids.map((id) => window.__432.idb.assetMeta(id)))).every(Boolean), zones.map((z) => z.assetId));
      const mid = zones[Math.max(0, Math.floor(zones.length / 2) - 1)];
      // Lo-fi: one recording — its own note, a fifth above and an octave below (stretched)
      const notes = zones.length === 1 ? [zones[0].note, zones[0].note + 7, zones[0].note - 12] : [zones[0].note, mid.note + 1, zones[zones.length - 1].note];
      const loop = zones.some((z) => z.loopEnd);
      const m = await H(page, async ({ id, notes, loop, vib }) => {
        const H = window.__432;
        const out = [];
        for (const note of [...notes, ...(loop ? [notes[1]] : [])]) {
          const held = out.length === notes.length; // the extra note: held 6 s, past the end of every recording
          const P = JSON.parse(JSON.stringify(H.getProject()));
          const beats = (held ? 6.5 : 2.0) * P.bpm / 60;
          P.clips = [{ id: 'c', type: 'midi', trackId: id, start: 0, length: Math.ceil(beats) + 1, name: 'c', notes: [{ id: 'n', pitch: note, start: 0, length: held ? 6 * P.bpm / 60 : 1.7 * P.bpm / 60, velocity: 100 }] }];
          P.tracks.forEach((x) => { x.mute = x.id !== id; x.solo = false; }); P.loop.enabled = false;
          const b = await H.renderProject(P, { from: 0, to: beats, tail: 0, limiter: false });
          const d = b.getChannelData(0), sr = b.sampleRate;
          let peak = 0; for (const x of d) peak = Math.max(peak, Math.abs(x));
          let on = 0; while (on < d.length && Math.abs(d[on]) < 0.02 * peak) on++;
          if (held) {
            const rms = (a, z) => { let e = 0; const i0 = on + Math.round(a * sr), i1 = on + Math.round(z * sr); for (let i = i0; i < i1; i++) e += d[i] * d[i]; return Math.sqrt(e / (i1 - i0)); };
            out.push({ early: rms(1, 2), late: rms(4.5, 5.5) });
            continue;
          }
          // fundamental: the stronger of partial 1 and 2 near the 432 note, Hann-windowed DFT (the build's measure)
          const want = 432 * Math.pow(2, (note - 69) / 12);
          const W = 1.44; // 0.06–1.5 s after the onset: the same window the build measured
          const s0 = on + Math.round(0.06 * sr), n = Math.round(W * sr), x = new Float64Array(n);
          for (let k = 0; k < n; k++) x[k] = (d[s0 + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (n - 1)));
          const mag = (f) => { const w = (2 * Math.PI * f) / sr; let re = 0, im = 0; for (let k = 0; k < n; k++) { re += x[k] * Math.cos(w * k); im -= x[k] * Math.sin(w * k); } return Math.hypot(re, im); };
          // pitch as the ear (and the build) hears it: partials 1–4 near the note, cents weighted by their strength
          const parts = [];
          for (const h of [1, 2, 3, 4]) {
            let bf = h * want, bm = -1;
            for (let c = -40; c <= 40; c += 2) { const f = h * want * Math.pow(2, c / 1200); const v = mag(f); if (v > bm) { bm = v; bf = f; } }
            for (let step = bf * 0.0006; step >= bf * 0.000005; step /= 2) for (const f of [bf - step, bf + step]) { const v = mag(f); if (v > bm) { bm = v; bf = f; } }
            if (vib) { // vibrato / ensembles: the partial is a cluster — its energy-weighted centre (as the build measured)
              let sw = 0, sf = 0;
              for (let c = -50; c <= 50; c += 2) { const f = h * want * Math.pow(2, c / 1200); const v = mag(f) ** 2; sw += v; sf += v * f; }
              bf = sf / sw;
            }
            parts.push({ h, m: bm, c: 1200 * Math.log2(bf / (h * want)) });
          }
          const top = Math.max(...parts.map((q) => q.m));
          const used = parts.filter((q) => q.m > 0.05 * top);
          const cents = used.reduce((a, q) => a + q.c * q.m, 0) / used.reduce((a, q) => a + q.m, 0);
          // octave guard: a zone an octave too low would have (almost) nothing at partials 1 and 3
          const oddEven = (parts[0].m + parts[2].m) / Math.max(parts[1].m, parts[3].m, 1e-12);
          out.push({ note, peak, cents, h: used.map((q) => q.h).join(''), oddEven });
        }
        return out;
      }, { id: tid, notes, loop, vib: L.fam === 'synthpad' });
      for (const r of m.slice(0, 3)) {
        rows.push(`${n} ${r.note}:${r.cents.toFixed(1)}¢`);
        if (r.peak < 0.02 || Math.abs(r.cents) > 10 || r.oddEven < 0.1) bad.push(`${n} note ${r.note}: peak ${r.peak.toFixed(3)}, ${r.cents.toFixed(1)} ¢ (partial ${r.h}), odd/even ${r.oddEven.toFixed(2)}`);
      }
      if (loop) { const r = m[3]; loops.push(`${n} ${(r.late / r.early).toFixed(2)}`); if (r.late < 0.3 * r.early) bad.push(`${n}: held note fades (${(r.late / r.early).toFixed(2)})`); }
      if (!stored || s.role !== L.fam || zones.length < (cat === 'Lo-fi' ? 1 : 4)) bad.push(`${n} (stored ${stored}, role ${s.role}, ${zones.length} zones)`);
    }
    if (cat === 'Recorded') ok(`${L.label}: all ${L.count} recorded instruments load, can be kept and render their 432 notes in the right octave (lowest zone, between zones, highest; ±10 ¢ in the export)`,
      bad.length === 0, bad.length ? 'BAD ' + bad.join(' | ') : rows.join(', '));
    else ok(`${L.label} › Lo-fi: ${catNames.length} one-recording sounds, kept and stretched over the keyboard stay on the 432 grid (own note, a fifth up, an octave down; ±10 ¢)`,
      catNames.length === 9 && bad.length === 0, bad.length ? 'BAD ' + bad.join(' | ') : rows.join(', '));
    ok(`${L.label} › ${cat}: sustaining sounds keep sounding past the 4 s recordings (seamless loop)`, (cat === 'Lo-fi' && L.fam === 'keys') || (loops.length > 0 && !bad.some((b) => b.includes('fades'))), loops.join(', ') || 'none loop (plucked/struck)');
    }

    // Custom: a recorded instrument saves with its zones and comes back
    const last = await synth();
    await page.click(`[data-testid="${L.fam}cat-Custom"]`);
    await page.click('[data-testid="custom-save-0"]');
    await page.waitForSelector('[data-testid=synth-sounds] .soundpad:not(.empty) .sname');
    const savedName = await page.textContent('[data-testid=synth-sounds] .soundpad:not(.empty) .sname');
    await page.click(`[data-testid="${L.fam}cat-Recorded"]`); await page.dblclick(`[data-testid="sound-${names[0]}"]`); await sleep(100);
    await page.click(`[data-testid="${L.fam}cat-Custom"]`); await page.dblclick(`[data-testid="sound-${savedName}"]`); await sleep(100);
    const mine = await synth();
    ok(`${L.label}: a recorded instrument saves to Custom with all its zones`,
      /^custom:/.test(mine.preset) && JSON.stringify(mine.sample) === JSON.stringify(last.sample), `${savedName} · ${mine.sample?.zones.length} zones`);
    await page.click(`[data-testid="remove-${savedName}"]`);
    await page.waitForSelector('[data-testid="custom-save-0"]');
  }
  const uniq = new Set(fetched);
  // a few piano/harp zones are byte-identical in Bass and Keys (same recording, same gain): one id, one download
  const ids = allIds.size;
  ok(`Each recording is downloaded once (${ids} distinct files in ${zonesTotal} zones), then played from this device`, uniq.size === ids && fetched.length === ids, `${fetched.length} requests, ${uniq.size} files`);
  ok('No page errors during Stage 16', errors.length === 0, errors.slice(0, 3).join(' | '));
};
