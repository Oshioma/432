// Stage 21 (post-release): per-drum FX — 12 effects (Tone, Crush, Drive, Vinyl / Tape, Resonator, Ring, Space, Echo,
// Motion, Punch, Pitch Drop, Chop / Pan), up to 3 per drum, presets plus knobs. Each one changes the exported hit;
// tails (echo, space, resonator) are kept in the export; tuned effects land on the 432 grid (resonator rings at its
// note, pitch drop ends on its note); the crusher really holds samples; the UI adds / presets / knobs / removes,
// effects stay when another sound is chosen, and undo works.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

const TYPES = ['tone', 'crush', 'drive', 'vinyl', 'resonator', 'ring', 'space', 'echo', 'motion', 'punch', 'drop', 'chop', 'reverse', 'swell', 'compress', 'octave', 'harmony', 'vibrato', 'tremolo', 'autofilter'];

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
  ok('All 20 effects change the exported snare hit (audible, no NaN, no runaway level)', bad.length === 0, bad.length ? 'BAD ' + bad.join(', ') : rows.join(' · '));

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

  // Reverse: the clap swells up into its attack (loudest at the end); intensity 0 = untouched
  const rv = await renderHit(CL, [{ type: 'reverse', preset: 'x', params: { length: 0.4, fade: 0.3 }, on: true }]);
  const lastLoud = (d, sr) => { let k = 0; for (let i = 0; i < Math.min(d.length, sr); i++) if (Math.abs(d[i]) > 0.01) k = i; return k / sr; };
  const argmax = (d, sr) => { let m = 0, k = 0; for (let i = 0; i < Math.min(d.length, sr); i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); k = i; } return k / sr; };
  const zero = await renderHit(CL, [{ type: 'echo', preset: 'x', params: { time: 2, feedback: 0.5, tone: 0.6, mix: 0.6 }, on: true, amount: 0 }]);
  const half = await renderHit(CL, [{ type: 'echo', preset: 'x', params: { time: 2, feedback: 0.5, tone: 0.6, mix: 0.6 }, on: true, amount: 0.5 }]);
  const full = await renderHit(CL, [{ type: 'echo', preset: 'x', params: { time: 2, feedback: 0.5, tone: 0.6, mix: 0.6 }, on: true }]);
  let zd = 0; for (let k = 0; k < zero.d.length; k++) zd = Math.max(zd, Math.abs(zero.d[k] - (dryClap.d[k] ?? 0)));
  const eh = rms(half.d, 0.25, 0.4, half.sr), ef = rms(full.d, 0.25, 0.4, full.sr);
  ok('Reverse: the clap plays backwards and peaks at its end (its length, up to 0.4 s); Intensity 0% leaves the hit untouched, 50% halves the echo',
    argmax(dryClap.d, dryClap.sr) < 0.05 && argmax(rv.d, rv.sr) > 0.15 && argmax(rv.d, rv.sr) > lastLoud(rv.d, rv.sr) - 0.06 && argmax(rv.d, rv.sr) < 0.42 && zd < 1e-4 && Math.abs(eh / ef - 0.5) < 0.08,
    `peak at ${argmax(dryClap.d, dryClap.sr).toFixed(3)} s → ${argmax(rv.d, rv.sr).toFixed(3)} s reversed (ends ${lastLoud(rv.d, rv.sr).toFixed(3)} s) · intensity 0 max diff ${zd.toExponential(1)} · echo 50% / 100% = ${(eh / ef).toFixed(2)}`);

  // the crusher holds samples (worklet loaded in the export)
  const cr = await renderHit(SN, [{ type: 'crush', preset: 'x', params: { bits: 6, rate: 4, mix: 1 }, on: true }]);
  let same = 0, n = 0; for (let k = 1; k < Math.round(0.15 * cr.sr); k++) { if (Math.abs(cr.d[k]) > 1e-4) { n++; if (cr.d[k] === cr.d[k - 1]) same++; } }
  ok('Crush holds samples at the lower rate (4 kHz → most neighbouring samples equal)', n > 100 && same / n > 0.7, `${(100 * same / Math.max(1, n)).toFixed(0)}% held`);

  // ---- UI
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'clip', drumPad: 1, drumFx: false, drumAdjust: false }); });
  await page.click('[data-testid=pad-fx]');
  await page.click('[data-testid=fxtab-all]');
  const listed = await page.$$eval('[data-testid^=fx-on-]', (els) => els.map((e) => e.getAttribute('data-testid').slice(6) + (e.checked ? '+' : '')));
  ok('FX lists all 20 effects grouped (Reverb & Echo first, then Shape … Movement), every one off', listed.length === 20 && listed[0] === 'echo' && listed[1] === 'space' && listed[2] === 'reverse' && listed.every((x) => !x.endsWith('+')) && !(await page.isVisible('[data-testid=fx-preset-space]')), listed.join(','));
  await page.click('[data-testid=fx-on-space]');
  await page.click('[data-testid=fx-on-crush]');
  await page.click('[data-testid=fx-on-resonator]');
  const pad = () => H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[1])));
  const sp = (p) => p.fx.find((f) => f.type === 'space');
  let p = await pad();
  const btn = await page.textContent('[data-testid=pad-fx]');
  ok('Switching effects on adds them in chain order on their first preset; the button shows the count; tuned ones start on the drum’s note',
    p.fx.map((f) => `${f.type}:${f.preset}`).join(',') === 'crush:12-bit Classic,resonator:Hollow,space:Small Room' && /FX · 3/.test(btn) && p.fx[1].params.note === p.rootNote,
    `${p.fx.map((f) => `${f.type}:${f.preset}`).join(', ')} · ${btn.trim()} · note ${p.fx[1].params.note}/${p.rootNote}`);

  await page.selectOption('[data-testid=fx-preset-space]', 'Hall');
  p = await pad();
  const hall = sp(p).preset === 'Hall' && sp(p).params.size === 0.7;
  await page.locator('[data-testid=fx-space-size] input[type=range]').fill('0.9');
  await page.locator('[data-testid=fx-space-mix] input[type=range]').fill('0.8');
  await page.locator('[data-testid=fx-space-amount] input[type=range]').fill('0.5');
  p = await pad();
  const edited = sp(p).preset === 'Hall' && sp(p).params.size === 0.9 && sp(p).amount === 0.5 && await page.isVisible('[data-testid=fx-edited-space]');
  await page.click('[data-testid=fx-space-size-reset]');
  p = await pad();
  const one = sp(p).params.size === 0.7 && sp(p).params.mix === 0.8 && sp(p).amount === 0.5;
  await page.click('[data-testid=fx-space-amount-reset]');
  p = await pad();
  const amt = sp(p).amount == null && sp(p).params.mix === 0.8;
  await page.click('[data-testid=fx-reset-space]');
  p = await pad();
  const all = sp(p).params.mix === 0.35 && !(await page.isVisible('[data-testid=fx-edited-space]')) && (await page.isDisabled('[data-testid=fx-reset-space]'));
  ok('A preset sets every dial; moved dials show “edited”; ↺ puts one dial (or the Intensity) back to the preset’s value; Reset puts them all back',
    hall && edited && one && amt && all, JSON.stringify({ hall, edited, one, amt, all }));
  await page.locator('[data-testid=fx-space-size] input[type=range]').fill('0.9');

  await page.click('[data-testid=fx-on-space]');
  p = await pad();
  const offKeeps = sp(p).on === false && sp(p).params.size === 0.9 && !(await page.isVisible('[data-testid=fx-space-size]'));
  await page.click('[data-testid=fx-on-space]');
  p = await pad();
  const backOn = sp(p).on === true && sp(p).params.size === 0.9 && sp(p).preset === 'Hall';
  await page.click('[data-testid=fx-on-crush]');
  await page.click('[data-testid="sound-Glass"]', { clickCount: 2 });
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[1].preset === 'Glass');
  p = await pad();
  ok('Switching an effect off keeps its settings (and on again brings them back); choosing another sound keeps the drum’s effects',
    offKeeps && backOn && p.fx.find((f) => f.type === 'crush').on === false && sp(p).params.size === 0.9, JSON.stringify({ offKeeps, backOn, fx: p.fx.map((f) => `${f.type}${f.on === false ? '(off)' : ''}`) }));
  for (let k = 0; k < 30; k++) await page.keyboard.press('Control+z');
  p = await pad();
  ok('Undo steps back through the effect edits to none', !p.fx || p.fx.every((f) => f.on === false) || p.fx.length === 0, JSON.stringify(p.fx ?? null));
  // the drum's own dials: ↺ back to the sound's values
  await page.click('[data-testid=pad-adjust]');
  await page.locator('[data-testid=pad-level] input[type=range]').fill('1.3');
  await page.locator('[data-testid=pad-tune] input[type=range]').fill('25');
  const moved = await pad();
  await page.click('[data-testid=pad-level-reset]'); await page.click('[data-testid=pad-tune-reset]');
  const back = await pad();
  ok('Adjust dials have ↺ too: Level and Tune go back to the sound’s own values', moved.gain === 1.3 && moved.tuneCents === 25 && Math.abs(back.gain - 0.8) < 1e-9 && back.tuneCents === 0, `${moved.gain}/${moved.tuneCents} → ${back.gain}/${back.tuneCents}`);
  ok('No page errors during Stage 21', errors.length === 0, errors.slice(0, 3).join(' | '));
};
