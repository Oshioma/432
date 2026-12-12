// Stage 39 (post-release; BUILD_PROGRESS Stage 48): the synth LFO — switched on in the LFO box, a bass's filter opens and closes in eighth
// notes in time with the song (twice as fast at double tempo), pitch vibrato and volume tremolo work, and the LFO box
// in the synth panel switches it on, off and between in-time and free speeds.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

// wobble speed: brightness (first difference energy / energy) in 20 ms windows, then the strongest period 0.05–1 s
const RENDER = async ({ lfo, bpm, base }) => {
  const W = window.__432, P = JSON.parse(JSON.stringify(W.getProject()));
  const t = P.tracks.find((x) => x.kind === 'synth');
  t.synth = { ...base, lfo }; P.bpm = bpm;
  P.clips = [{ id: 'c', type: 'midi', trackId: t.id, start: 0, length: 16, name: 'c', notes: [{ id: 'n', pitch: 33, start: 0, length: 16, velocity: 110 }] }];
  P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.solo = false; x.soundFx = []; }); P.loop.enabled = false;
  const secs = 3;
  const buf = await W.renderProject(P, { from: 0, to: (secs * bpm) / 60, tail: 0, limiter: false });
  const d = buf.getChannelData(0), sr = buf.sampleRate, win = Math.round(0.02 * sr);
  const env = [], amp = [];
  for (let i = Math.round(0.3 * sr); i + win < Math.min(d.length, secs * sr); i += win) {
    let e = 0, h = 0; for (let k = i + 1; k < i + win; k++) { e += d[k] * d[k]; h += (d[k] - d[k - 1]) ** 2; }
    env.push(Math.sqrt(h / (e + 1e-12))); amp.push(Math.sqrt(e / win));
  }
  const per = (x) => {
    const m = x.reduce((a, b) => a + b, 0) / x.length, y = x.map((v) => v - m); let best = 0, bestR = -1;
    const R = [];
    for (let lag = 3; lag < 50; lag++) { let a = 0, e = 0; for (let k = 0; k + lag < y.length; k++) { a += y[k] * y[k + lag]; e += y[k] * y[k]; } R[lag] = a / (e + 1e-12); if (R[lag] > bestR) { bestR = R[lag]; best = lag; } }
    // the first peak nearly as strong as the best (not a multiple of the period)
    for (let lag = 4; lag < best; lag++) if (R[lag] >= 0.85 * bestR && R[lag] >= R[lag - 1] && R[lag] >= (R[lag + 1] ?? -1)) { bestR = R[lag]; best = lag; break; }
    const sd = Math.sqrt(y.reduce((a, b) => a + b * b, 0) / y.length);
    return { period: best * 0.02, r: bestR, swing: sd / (m + 1e-12) };
  };
  return { bright: per(env), amp: per(amp) };
};

stages[39] = async (browser) => {
  const { page, errors } = await open(browser);
  // a wobble made with the LFO box on the Bass track's own sound (Filter, 1/8 in time)
  const base = await H(page, () => {
    const t = window.__432.getProject().tracks.find((x) => x.name === 'Bass');
    window.__432.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument' });
    return t.id;
  });
  await page.waitForSelector('[data-testid=lfo-target]');
  const startOff = await page.inputValue('[data-testid=lfo-target]');
  const offHidesDepth = !(await page.isVisible('[data-testid=lfo-depth]'));
  await page.selectOption('[data-testid=lfo-target]', 'filter');
  await page.waitForFunction((id) => !!window.__432.getProject().tracks.find((t) => t.id === id).synth.lfo?.depth, base);
  const wob = await H(page, (id) => window.__432.getProject().tracks.find((t) => t.id === id).synth, base);
  const { lfo, ...plain } = wob;
  const at120 = await H(page, RENDER, { lfo, bpm: 120, base: plain });
  const at60 = await H(page, RENDER, { lfo, bpm: 60, base: plain });
  const none = await H(page, RENDER, { lfo: undefined, bpm: 120, base: plain });
  ok(`The Bass starts with the LFO off; LFO box → Filter makes “${plain.preset ?? 'the bass'}” wobble: brightness rises and falls every eighth note — 0.25 s at 120 BPM, 0.5 s at 60 BPM — and without the LFO it holds still`,
    startOff === 'off' && offHidesDepth && lfo && lfo.target === 'filter' && lfo.sync === 2 && Math.abs(at120.bright.period - 0.25) <= 0.03 && at120.bright.r > 0.5 && Math.abs(at60.bright.period - 0.5) <= 0.05 && at60.bright.r > 0.5
      && at120.bright.swing > 2.5 * none.bright.swing,
    JSON.stringify({ startOff, lfo, at120: at120.bright, at60: at60.bright, none: none.bright }, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));

  const trem = await H(page, RENDER, { lfo: { target: 'volume', wave: 'sine', rate: 5, depth: 0.8 }, bpm: 120, base: { ...plain, resonance: 1 } });
  const vib = await H(page, RENDER, { lfo: { target: 'pitch', wave: 'sine', rate: 4, depth: 1 }, bpm: 120, base: { ...plain, cutoff: 3000, resonance: 1 } });
  ok('Volume LFO pulses the level at its free rate (5 Hz → 0.2 s); a pitch LFO renders cleanly',
    Math.abs(trem.amp.period - 0.2) <= 0.03 && trem.amp.swing > 0.2 && Number.isFinite(vib.amp.swing), JSON.stringify({ trem: trem.amp, vib: vib.amp }, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));

  // the LFO box
  const shown = await page.inputValue('[data-testid=lfo-target]');
  const speed = await page.inputValue('[data-testid=lfo-sync]');
  await page.selectOption('[data-testid=lfo-sync]', 'free');
  const rateKnob = await page.isVisible('[data-testid=lfo-rate]');
  await page.selectOption('[data-testid=lfo-target]', 'pitch');
  const p1 = await H(page, (id) => window.__432.getProject().tracks.find((t) => t.id === id).synth.lfo, base);
  await page.selectOption('[data-testid=lfo-target]', 'off');
  const p2 = await H(page, (id) => window.__432.getProject().tracks.find((t) => t.id === id).synth.lfo, base);
  const hidden = !(await page.isVisible('[data-testid=lfo-depth]'));
  ok('The LFO box shows Filter at 1/8 (in time); Free shows a Rate knob; it can move the pitch instead, and Off turns it off',
    shown === 'filter' && speed === 's2' && rateKnob && p1.target === 'pitch' && p1.sync === undefined && p2.depth === 0 && hidden, JSON.stringify({ shown, speed, rateKnob, p1, p2, hidden }));
  ok('No page errors during Stage 39', errors.length === 0, errors.slice(0, 3).join(' | '));
};
