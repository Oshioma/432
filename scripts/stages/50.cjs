// Stage 50 (BUILD_PROGRESS Stage 70): playback keeps up when the computer is busy — shared reverb/echo per drum,
// a longer / adaptive lookahead, and the “Smoother playback” option.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[50] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.mouse.click(700, 300);
  // Glued Mix (Drive kick, Plate snare, Tone hats) with a busy pattern
  const setup = await H(page, async () => {
    const A = window.__432, t = A.getProject().tracks.find((x) => x.kind === 'drums');
    A.C.setDrumKit(t.id, 'Glued Mix'); await new Promise((r) => setTimeout(r, 1200));
    A.commit((d) => { for (const c of d.clips) if (c.type === 'drums' && c.trackId === t.id) c.steps = c.steps.map((row, i) => row.map((_, s) => (s % 2 === 0 || i < 2 ? 0.9 : 0))); });
    const secs = 32 * 60 / A.getProject().bpm;
    const timeIt = async (strip) => { const pr = JSON.parse(JSON.stringify(A.getProject())); const tt = pr.tracks.find((x) => x.id === t.id); if (strip) tt.drums.pads.forEach((pd) => { pd.fx = []; }); const t0 = performance.now(); const b = await A.renderProject(pr, { from: 0, to: 32, tail: 0, stem: { trackId: t.id, mode: 'dry' } }); return { pct: (performance.now() - t0) / 1000 / secs * 100, b }; };
    const none = await timeIt(true), all = await timeIt(false);
    // the snare's Plate is still there: more energy after the hits than without effects
    const rms = (b) => { const d = b.getChannelData(0); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); };
    return { id: t.id, none: +none.pct.toFixed(1), all: +all.pct.toFixed(1), ratio: +(all.pct / none.pct).toFixed(2), wet: +(rms(all.b) / rms(none.b)).toFixed(3) };
  });
  ok('Drum effects cost far less: Glued Mix with a busy pattern costs under twice the same kit without effects (a reverb per snare hit cost ~4×), and the reverb is still heard',
    setup.ratio < 2 && setup.wet > 1.0, JSON.stringify(setup));

  // live: every snare hit shares one reverb; stopping clears it
  const live = await H(page, async () => {
    const A = window.__432; A.ui.set({ selectedTrackId: null });
    await A.C.togglePlay(); await new Promise((r) => setTimeout(r, 2500));
    const during = A.sharedFxCount(A.engine.ctx), playing = A.engine.playing;
    A.C.stopTransport(); await new Promise((r) => setTimeout(r, 100));
    return { during, playing, after: A.sharedFxCount(A.engine.ctx) };
  });
  ok('While playing, all the snare hits share one reverb (not one each); stopping clears it so no tail rings on', live.playing && live.during >= 1 && live.during <= 2 && live.after === 0, JSON.stringify(live));

  // a stalled page: the scheduler notices and plans further ahead
  const stall = await H(page, async () => {
    const A = window.__432; await A.C.togglePlay(); await new Promise((r) => setTimeout(r, 400));
    const before = { la: A.engine.lookahead, stalls: A.engine.stalls };
    const t0 = performance.now(); while (performance.now() - t0 < 300) { /* busy */ }
    await new Promise((r) => setTimeout(r, 120));
    const after = { la: +A.engine.lookahead.toFixed(3), stalls: A.engine.stalls };
    const beat1 = A.engine.currentBeat(); await new Promise((r) => setTimeout(r, 500)); const beat2 = A.engine.currentBeat();
    A.C.stopTransport();
    return { before, after, moving: beat2 > beat1 };
  });
  ok('Notes are planned 0.2 s ahead, and further after the page stalls (busy tabs), so a hiccup doesn’t leave a gap',
    stall.before.la >= 0.2 && stall.after.stalls > stall.before.stalls && stall.after.la > 0.4 && stall.moving, JSON.stringify(stall));

  // Smoother playback: remembered, applies after a reload (declining the reload keeps it for next time)
  page.once('dialog', (d) => d.dismiss());
  await page.hover('[data-testid=speaker]');
  await page.click('[data-testid=smooth-playback]');
  await page.waitForTimeout(300);
  const saved = await H(page, () => localStorage.getItem('432.smoothPlayback'));
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  await page.hover('[data-testid=speaker]');
  const checked = await page.isChecked('[data-testid=smooth-playback]');
  await H(page, () => localStorage.setItem('432.smoothPlayback', '0'));
  ok('“Smoother playback” (speaker pop-up) is remembered and on after a reload', saved === '1' && checked, JSON.stringify({ saved, checked }));

  // Carillon bells: notes calculated once then played back — a run of notes costs about what a simple synth does
  const bell = await H(page, async () => {
    const A = window.__432, t = A.getProject().tracks.find((x) => x.kind === 'synth');
    const snd = A.SYNTH_LIBRARIES.bells.sounds.find((x) => x.key === 'Carillon');
    const notes = Array.from({ length: 64 }, (_, i) => ({ id: 'n' + i, pitch: 60 + (i % 8), start: i * 0.5, length: 0.45, velocity: 100 }));
    const run = async (bellOn) => {
      const pr = JSON.parse(JSON.stringify(A.getProject())); const tt = pr.tracks.find((x) => x.id === t.id);
      tt.synth = A.withSynthSound(snd.params, 'bells', snd.key); if (!bellOn) delete tt.synth.modes;
      const c = pr.clips.find((x) => x.trackId === t.id && x.type === 'midi'); c.start = 0; c.length = 32; c.notes = notes;
      pr.clips = pr.clips.filter((x) => x.trackId === t.id); pr.tracks = [tt];
      await A.renderProject(pr, { from: 0, to: 1, tail: 0 }); // first pass calculates the bell notes
      const t0 = performance.now(); const b = await A.renderProject(pr, { from: 0, to: 32, tail: 0 }); const ms = performance.now() - t0;
      let pk = 0; for (const v of b.getChannelData(0)) pk = Math.max(pk, Math.abs(v)); return { ms, pk };
    };
    const sine = await run(false), carillon = await run(true);
    // live: a note nobody has played yet still sounds straight away (calculated live that once)
    A.ui.set({ selectedTrackId: t.id }); A.commit((d) => { d.tracks.find((x) => x.id === t.id).synth = A.withSynthSound(snd.params, 'bells', snd.key); });
    const e = A.engine, peak = async () => { let m = 0; for (let i = 0; i < 6; i++) { const a = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(a); for (const v of a) m = Math.max(m, Math.abs(v)); await new Promise((r) => setTimeout(r, 30)); } return m; };
    const before = A.bellCacheSize();
    A.C.handleMidi({ type: 'on', note: 50, velocity: 0.7 }); const livePk = await peak(); A.C.handleMidi({ type: 'off', note: 50, velocity: 0 });
    await new Promise((r) => setTimeout(r, 800));
    return { ratio: +(carillon.ms / sine.ms).toFixed(2), sineMs: Math.round(sine.ms), bellMs: Math.round(carillon.ms), bellPk: +carillon.pk.toFixed(3), livePk: +livePk.toFixed(3), cached: A.bellCacheSize() > before };
  });
  ok('Carillon bells are calculated once per note and played back: a run of notes costs under 2.5× a plain synth (was ~5×), and a brand-new note still rings straight away',
    bell.ratio < 2.5 && bell.bellPk > 0.05 && bell.livePk > 0.02 && bell.cached, JSON.stringify(bell));

  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
