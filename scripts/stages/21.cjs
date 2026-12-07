// Stage 21 (post-release): per-drum FX — 12 effects (Tone, Crush, Drive, Vinyl / Tape, Resonator, Ring, Space, Echo,
// Motion, Punch, Pitch Drop, Chop / Pan), up to 3 per drum, presets plus knobs. Each one changes the exported hit;
// tails (echo, space, resonator) are kept in the export; tuned effects land on the 432 grid (resonator rings at its
// note, pitch drop ends on its note); the crusher really holds samples; the UI adds / presets / knobs / removes,
// effects stay when another sound is chosen, and undo works.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

const TYPES = ['tone', 'crush', 'drive', 'vinyl', 'resonator', 'ring', 'space', 'echo', 'motion', 'punch', 'drop', 'chop'];

stages[21] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);

  // render one hit of pad `i` with `fx` (in the app's export), return samples of the left channel
  const renderHit = (i, fx, secs = 2.5) => H(page, async ({ i, fx, secs }) => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'drums');
    t.drums.pads[i].fx = fx;
    const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[i][0] = 1;
    P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.fx = { ...(x.fx || {}), sendReverb: 0, sendDelay: 0 }; }); P.loop.enabled = false; P.bpm = 120;
    const b = await H.renderProject(P, { from: 0, to: 4, tail: 0, limiter: false });
    const d = b.getChannelData(0), sr = b.sampleRate;
    const n = Math.min(d.length, Math.round(secs * sr));
    return { sr, d: Array.from(d.subarray(0, n)), tailLen: b.duration };
  }, { i, fx, secs });
  const rms = (d, a, b, sr) => { let s = 0, n = 0; for (let k = Math.round(a * sr); k < Math.min(d.length, Math.round(b * sr)); k++) { s += d[k] * d[k]; n++; } return Math.sqrt(s / Math.max(1, n)); };
  const peakHz = (d, sr, a, b, lo, hi) => {
    const s0 = Math.round(a * sr), n = Math.round((b - a) * sr), x = new Float64Array(n);
    for (let k = 0; k < n; k++) x[k] = (d[s0 + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (n - 1)));
    const mag = (f) => { const w = (2 * Math.PI * f) / sr; let re = 0, im = 0; for (let k = 0; k < n; k += 2) { re += x[k] * Math.cos(w * k); im -= x[k] * Math.sin(w * k); } return Math.hypot(re, im); };
    let bf = lo, bm = -1; for (let f = lo; f <= hi; f += 0.5) { const v = mag(f); if (v > bm) { bm = v; bf = f; } }
    for (let st = 0.25; st >= 0.02; st /= 2) for (const f of [bf - st, bf + st]) { const v = mag(f); if (v > bm) { bm = v; bf = f; } }
    return bf;
  };
  const defs = await H(page, () => Object.fromEntries(Object.entries(window.__432.padFx.FX_DEFS).map(([k, v]) => [k, v.presets[0].params])));
  const pads = await H(page, () => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads.map((p) => p.name));
  const SN = pads.indexOf('Snare'), CL = pads.indexOf('Clap'), B8 = pads.indexOf('808');

  // every effect changes the hit, without NaNs or silence
  const dry = await renderHit(SN, []);
  const rows = [], bad = [];
  for (const type of TYPES) {
    const params = { ...defs[type] }; if (type === 'resonator' || type === 'ring') params.note = 69; if (type === 'drop') params.start = 0; // the snare is short: drop from the start
    const r = await renderHit(SN, [{ type, preset: 'x', params, on: true }]);
    let diff = 0, nan = 0, peak = 0;
    for (let k = 0; k < r.d.length; k++) { const x = r.d[k]; if (!Number.isFinite(x)) nan++; peak = Math.max(peak, Math.abs(x)); diff += (x - (dry.d[k] ?? 0)) ** 2; }
    const rel = Math.sqrt(diff / r.d.length) / Math.max(1e-6, rms(dry.d, 0, 2.5, dry.sr));
    rows.push(`${type} ${rel.toFixed(2)}`);
    if (nan || peak < 0.01 || rel < 0.05 || peak > 4) bad.push(`${type} (diff ${rel.toFixed(3)}, peak ${peak.toFixed(2)}, NaN ${nan})`);
  }
  ok('All 12 effects change the exported snare hit (audible, no NaN, no runaway level)', bad.length === 0, bad.length ? 'BAD ' + bad.join(', ') : rows.join(' · '));

  // tails survive in the export
  const dryClap = await renderHit(CL, []);
  const echo = await renderHit(CL, [{ type: 'echo', preset: 'x', params: { time: 4, feedback: 0.4, tone: 0.7, mix: 0.6 }, on: true }]);
  const space = await renderHit(CL, [{ type: 'space', preset: 'x', params: { size: 0.7, damp: 0.4, predelay: 20, mix: 0.5 }, on: true }]);
  const e1 = rms(echo.d, 0.5, 0.62, echo.sr), e0 = rms(dryClap.d, 0.5, 0.62, dryClap.sr), s1 = rms(space.d, 0.8, 1.2, space.sr), s0 = rms(dryClap.d, 0.8, 1.2, dryClap.sr);
  ok('Echo repeats a quarter note later (0.5 s at 120 BPM) and Space rings on after the clap', e1 > 0.003 && e1 > 10 * e0 && s1 > 0.001 && s1 > 10 * s0, `echo ${e1.toFixed(4)} vs dry ${e0.toFixed(5)} · space ${s1.toFixed(4)} vs ${s0.toFixed(5)} · clap ${rms(dryClap.d, 0, 0.1, dryClap.sr).toFixed(4)} · space early ${rms(space.d, 0.1, 0.4, space.sr).toFixed(4)}`);

  // tuned effects: on the 432 grid
  const res = await renderHit(CL, [{ type: 'resonator', preset: 'x', params: { note: 69, decay: 0.9, harmonics: 1, mix: 1 }, on: true }]);
  const rHz = peakHz(res.d, res.sr, 0.25, 0.75, 380, 480);
  const drop = await renderHit(B8, [{ type: 'drop', preset: 'x', params: { amount: 2, start: 0, length: 0.25 }, on: true }]);
  const root = await H(page, (i) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[i].rootNote, B8);
  const want = 432 * Math.pow(2, (root - 7 - 69) / 12);
  const dHz = peakHz(drop.d, drop.sr, 0.45, 1.1, want * 0.8, want * 1.25);
  const rc = 1200 * Math.log2(rHz / 432), dc = 1200 * Math.log2(dHz / want);
  ok('Tuned effects land on 432 notes: the Resonator on A4 rings at 432 Hz; Pitch Drop by a fifth ends on the 808’s note − 7 semitones (±10 ¢)',
    Math.abs(rc) < 10 && Math.abs(dc) < 10, `resonator ${rHz.toFixed(2)} Hz (${rc.toFixed(1)} ¢) · drop ${dHz.toFixed(2)} / ${want.toFixed(2)} Hz (${dc.toFixed(1)} ¢)`);

  // the crusher holds samples (worklet loaded in the export)
  const cr = await renderHit(SN, [{ type: 'crush', preset: 'x', params: { bits: 6, rate: 4, mix: 1 }, on: true }]);
  let same = 0, n = 0; for (let k = 1; k < Math.round(0.15 * cr.sr); k++) { if (Math.abs(cr.d[k]) > 1e-4) { n++; if (cr.d[k] === cr.d[k - 1]) same++; } }
  ok('Crush holds samples at the lower rate (4 kHz → most neighbouring samples equal)', n > 100 && same / n > 0.7, `${(100 * same / Math.max(1, n)).toFixed(0)}% held`);

  // ---- UI
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'clip', drumPad: 1, drumFx: false, drumAdjust: false }); });
  await page.click('[data-testid=pad-fx]');
  await page.selectOption('[data-testid=fx-add]', 'crush');
  await page.selectOption('[data-testid=fx-add]', 'space');
  await page.selectOption('[data-testid=fx-add]', 'resonator');
  const pad = () => H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[1])));
  let p = await pad();
  const full = await page.$eval('[data-testid=fx-add]', (s) => s.disabled);
  const btn = await page.textContent('[data-testid=pad-fx]');
  ok('FX ▸ adds up to 3 effects to the chosen drum, each starting on its first preset; the button shows the count; a 4th is refused',
    p.fx.map((f) => `${f.type}:${f.preset}`).join(',') === 'crush:12-bit Classic,space:Small Room,resonator:Hollow' && full && /FX · 3/.test(btn) && p.fx[2].params.note === p.rootNote,
    `${p.fx.map((f) => `${f.type}:${f.preset}`).join(', ')} · ${btn.trim()} · note ${p.fx[2].params.note}/${p.rootNote}`);

  await page.selectOption('[data-testid=fx-preset-1]', 'Hall');
  p = await pad();
  const hall = p.fx[1].preset === 'Hall' && p.fx[1].params.size === 0.7;
  const knob = page.locator('[data-testid=fx-1] input[type=range]').first();
  await knob.fill('0.9');
  p = await pad();
  ok('Choosing a preset sets its knobs; moving a knob makes it Custom', hall && p.fx[1].preset === '' && p.fx[1].params.size === 0.9 && (await page.$eval('[data-testid=fx-preset-1]', (s) => s.value)) === '', JSON.stringify(p.fx[1]));

  await page.click('[data-testid=fx-on-0]');
  await page.click('[data-testid=fx-remove-2]');
  p = await pad();
  const offOk = p.fx.length === 2 && p.fx[0].on === false;
  await page.click('[data-testid="sound-Glass"]', { clickCount: 2 });
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[1].preset === 'Glass');
  p = await pad();
  ok('An effect can be switched off or removed; choosing another sound keeps the drum’s effects', offOk && p.fx.length === 2 && p.fx[1].type === 'space', p.fx.map((f) => `${f.type}${f.on === false ? '(off)' : ''}`).join(', '));
  for (let k = 0; k < 8; k++) await page.keyboard.press('Control+z');
  p = await pad();
  ok('Undo steps back through the effect edits to none', !p.fx || p.fx.length === 0, JSON.stringify(p.fx ?? null));
  ok('No page errors during Stage 21', errors.length === 0, errors.slice(0, 3).join(' | '));
};
