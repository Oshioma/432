// Stage 22 (post-release): sound FX on instrument and audio tracks — the 20 effects (13 from the drum set + Swell,
// Compress, Octave, Harmony, Vibrato, Tremolo, Auto-Filter) on every note / clip, in tabs by kind with 🥁 / ♪ tags.
// Each effect changes an exported note; Octave and Harmony land on 432 notes; Reverse plays a note backwards and an
// audio clip backwards; the panel's tabs, tags, switches and ↺ work; live keys play through the chain.
const { stages, open, ok, wavBuf } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const SR = 44100;

stages[22] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);

  // one note on the first synth track (a plain sine unless `synth` overrides), rendered in the app's export
  const renderNote = (fx, opts = {}) => H(page, async ({ fx, opts }) => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'synth');
    t.synth = { ...t.synth, wave: 'sine', wave2: 'none', sub: 0, fm: undefined, sample: undefined, filterEnv: 0, cutoff: 20000, attack: 0.005, decay: 0.3, sustain: 1, release: 0.1, gain: 0.6, ...(opts.synth || {}) };
    t.soundFx = fx;
    P.clips = [{ id: 'c', type: 'midi', trackId: t.id, start: 0, length: 4, name: 'c', notes: [{ id: 'n', pitch: opts.pitch ?? 69, start: 0, length: opts.beats ?? 2, velocity: 100 }] }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.fx = { ...(x.fx || {}), sendReverb: 0, sendDelay: 0 }; }); P.loop.enabled = false; P.bpm = 120;
    const b = await H.renderProject(P, { from: 0, to: 4, tail: 0.5, limiter: false });
    const d = b.getChannelData(0);
    return { sr: b.sampleRate, d: Array.from(d.subarray(0, Math.min(d.length, Math.round(2.5 * b.sampleRate)))) };
  }, { fx, opts });
  const rms = (d, a, b, sr) => { let s = 0, n = 0; for (let k = Math.round(a * sr); k < Math.min(d.length, Math.round(b * sr)); k++) { s += d[k] * d[k]; n++; } return Math.sqrt(s / Math.max(1, n)); };
  const peakHz = (d, sr, a, b, lo, hi) => {
    const s0 = Math.round(a * sr), n = Math.round((b - a) * sr), x = new Float64Array(n);
    for (let k = 0; k < n; k++) x[k] = (d[s0 + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (n - 1)));
    const mag = (f) => { const w = (2 * Math.PI * f) / sr; let re = 0, im = 0; for (let k = 0; k < n; k += 2) { re += x[k] * Math.cos(w * k); im -= x[k] * Math.sin(w * k); } return Math.hypot(re, im); };
    let bf = lo, bm = -1; for (let f = lo; f <= hi; f += 0.5) { const v = mag(f); if (v > bm) { bm = v; bf = f; } }
    for (let st = 0.25; st >= 0.02; st /= 2) for (const f of [bf - st, bf + st]) { const v = mag(f); if (v > bm) { bm = v; bf = f; } }
    return bf;
  };
  const argmax = (d, sr, a = 0, b = 2.5) => { let m = 0, k = 0; for (let i = Math.round(a * sr); i < Math.min(d.length, b * sr); i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); k = i; } return k / sr; };
  const defs = await H(page, () => Object.fromEntries(Object.entries(window.__432.padFx.FX_DEFS).map(([k, v]) => [k, v.presets[0].params])));
  const types = Object.keys(defs);

  // every effect changes the note (no NaN, no silence, no runaway)
  const dry = await renderNote([]);
  const rows = [], bad = [];
  for (const type of types) {
    const params = { ...defs[type] }; if (type === 'resonator' || type === 'ring') params.note = 64; if (type === 'drop') params.start = 0.2;
    if (type === 'crush') Object.assign(params, { bits: 6, rate: 8 }); // 12-bit on a pure sine is (rightly) subtle
    const r = await renderNote([{ type, preset: 'x', params, on: true }]);
    let diff = 0, nan = 0, peak = 0;
    for (let k = 0; k < r.d.length; k++) { const x = r.d[k]; if (!Number.isFinite(x)) nan++; peak = Math.max(peak, Math.abs(x)); diff += (x - (dry.d[k] ?? 0)) ** 2; }
    const rel = Math.sqrt(diff / r.d.length) / Math.max(1e-6, rms(dry.d, 0, 2.5, dry.sr));
    rows.push(`${type} ${rel.toFixed(2)}`);
    if (nan || peak < 0.01 || rel < 0.05 || peak > 4) bad.push(`${type} (diff ${rel.toFixed(3)}, peak ${peak.toFixed(2)}, NaN ${nan})`);
  }
  ok(`All ${types.length} effects change an exported synth note (audible, no NaN, no runaway level)`, types.length === 20 && bad.length === 0, bad.length ? 'BAD ' + bad.join(', ') : rows.join(' · '));

  // tuned: Octave below A4 → 216 Hz; Harmony a fifth up → 648 Hz (only the added voice: Original 0)
  const oct = await renderNote([{ type: 'octave', preset: 'x', params: { mode: 0, level: 1, dry: 0 }, on: true }]);
  const fifth = await renderNote([{ type: 'harmony', preset: 'x', params: { voice1: 3, voice2: 0, level: 1, dry: 0 }, on: true }]);
  const oHz = peakHz(oct.d, oct.sr, 0.3, 0.9, 150, 320), hHz = peakHz(fifth.d, fifth.sr, 0.3, 0.9, 500, 800);
  const c = (f, want) => 1200 * Math.log2(f / want);
  ok('Octave and Harmony land on 432 notes: A4 an octave down = 216 Hz, a fifth up = 648 Hz (±10 ¢)',
    Math.abs(c(oHz, 216)) < 10 && Math.abs(c(hHz, 648)) < 10 && rms(oct.d, 0.3, 0.9, oct.sr) > 0.05,
    `octave ${oHz.toFixed(2)} Hz (${c(oHz, 216).toFixed(1)} ¢) · fifth ${hHz.toFixed(2)} Hz (${c(hHz, 648).toFixed(1)} ¢) · level ${rms(oct.d, 0.3, 0.9, oct.sr).toFixed(3)}`);

  // Swell: the note starts silent and is loud after its time; Tremolo pulses at 1/8 (4 Hz at 120 BPM)
  const sw = await renderNote([{ type: 'swell', preset: 'x', params: { time: 0.8, curve: 0, from: 0 }, on: true }]);
  const tr = await renderNote([{ type: 'tremolo', preset: 'x', params: { rate: 3, shape: 0, depth: 1 }, on: true }]);
  const env = (d, sr, a, b) => { const out = []; for (let t = a; t < b; t += 0.01) out.push(rms(d, t, t + 0.01, sr)); return out; };
  const te = env(tr.d, tr.sr, 0.2, 0.7), tmin = Math.min(...te), tmax = Math.max(...te);
  ok('Swell fades each note in over its time; Tremolo pulses the volume in time with the song',
    rms(sw.d, 0.0, 0.08, sw.sr) < 0.25 * rms(sw.d, 0.85, 0.95, sw.sr) && tmin < 0.25 * tmax,
    `swell ${rms(sw.d, 0, 0.08, sw.sr).toFixed(3)} → ${rms(sw.d, 0.85, 0.95, sw.sr).toFixed(3)} · tremolo ${tmin.toFixed(3)}…${tmax.toFixed(3)}`);

  // Reverse on a note: a plucked note (decays) played backwards gets louder towards the end of its window
  const pluck = { decay: 0.4, sustain: 0, release: 0.05 };
  const fwd = await renderNote([], { synth: pluck });
  const bwd = await renderNote([{ type: 'reverse', preset: 'x', params: { length: 0.6, fade: 0 }, on: true }], { synth: pluck });
  ok('Reverse on a note: a plucked note plays backwards, quiet first and loudest at the end of its window (0.6 s)',
    argmax(fwd.d, fwd.sr) < 0.1 && argmax(bwd.d, bwd.sr) > 0.45 && argmax(bwd.d, bwd.sr) < 0.62,
    `peak ${argmax(fwd.d, fwd.sr).toFixed(3)} s → ${argmax(bwd.d, bwd.sr).toFixed(3)} s`);

  // Reverse on an audio clip: a rising ramp (quiet → loud) comes out falling
  const ramp = [...wavBuf(Float32Array.from({ length: 2 * SR }, (_, i) => (0.05 + 0.4 * i / (2 * SR)) * Math.sin(2 * Math.PI * 216 * i / SR)))];
  const clipRev = await H(page, async (wav) => {
    const H = window.__432;
    await H.C.importFiles([new File([new Uint8Array(wav)], 'ramp.wav', { type: 'audio/wav' })], { beat: 0 });
    const p0 = JSON.parse(JSON.stringify(H.getProject()));
    const clip = p0.clips.find((c) => c.type === 'audio'), at = p0.tracks.find((t) => t.id === clip.trackId);
    const r = async (fx) => {
      const P = JSON.parse(JSON.stringify(p0)); P.loop.enabled = false;
      P.tracks.forEach((x) => { x.mute = x.id !== at.id; x.fx = { ...(x.fx || {}), sendReverb: 0, sendDelay: 0 }; });
      P.tracks.find((x) => x.id === at.id).soundFx = fx; P.clips = [P.clips.find((c) => c.id === clip.id)];
      const b = await H.renderProject(P, { from: 0, to: 4, tail: 0, limiter: false });
      const d = b.getChannelData(0), sr = b.sampleRate, a = (t0, t1) => { let m = 0; for (let i = Math.round(t0 * sr); i < Math.round(t1 * sr); i++) m = Math.max(m, Math.abs(d[i])); return m; };
      return [a(0.1, 0.3), a(1.7, 1.9)];
    };
    return { fwd: await r([]), rev: await r([{ type: 'reverse', preset: 'x', params: { length: 1, fade: 0 }, on: true }]) };
  }, ramp);
  ok('Reverse on an audio track plays the clip backwards (a rising ramp comes out falling)',
    clipRev.fwd[0] < 0.5 * clipRev.fwd[1] && clipRev.rev[0] > 2 * clipRev.rev[1], JSON.stringify(clipRev));

  // ---- UI: Instrument › FX on the synth track
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'synth'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument', trackFx: false, fxTab: 'all' }); });
  await page.click('[data-testid=track-fx]');
  await page.click('[data-testid=fxtab-pitch]');
  const pitchTab = await page.$$eval('[data-testid^=fx-on-]', (els) => els.map((e) => e.getAttribute('data-testid').slice(6)));
  await page.click('[data-testid=fxtab-all]');
  const tagTone = await page.textContent('[data-testid=fx-tag-tone]'), tagVib = await page.textContent('[data-testid=fx-tag-vibrato]');
  const nAll = await page.locator('[data-testid^=fx-on-]').count();
  ok('Instrument › FX: tabs by kind (Pitch shows Resonator, Ring, Octave, Harmony, Pitch Drop); All shows 20; drum effects are tagged 🥁, the new ones ♪',
    pitchTab.join(',') === 'resonator,ring,octave,harmony,drop' && nAll === 20 && /drum/.test(tagTone) && /notes/.test(tagVib),
    `pitch: ${pitchTab.join(',')} · all ${nAll} · tone “${tagTone.trim()}” · vibrato “${tagVib.trim()}”`);
  await page.click('[data-testid=fxtab-movement]');
  await page.click('[data-testid=fx-on-vibrato]');
  const trk = () => H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'synth').soundFx ?? [])));
  let fx = await trk();
  const tabLabel = await page.textContent('[data-testid=fxtab-movement]'), btn = await page.textContent('[data-testid=track-fx]');
  await page.locator('[data-testid=fx-vibrato-depth] input[type=range]').fill('80');
  const moved = (await trk()).find((f) => f.type === 'vibrato').params.depth;
  await page.click('[data-testid=fx-vibrato-depth-reset]');
  const back = (await trk()).find((f) => f.type === 'vibrato').params.depth;
  ok('Switching Vibrato on adds it to the track (tab and button show the count); ↺ puts its Depth back to the preset',
    fx.length === 1 && fx[0].type === 'vibrato' && fx[0].preset === 'Gentle' && /1/.test(tabLabel) && /1 on/.test(btn) && moved === 80 && back === 12,
    `${JSON.stringify(fx.map((f) => f.type))} · tab “${tabLabel.trim()}” · button “${btn.trim()}” · depth ${moved} → ${back}`);

  // live keys through the chain (Reverse needs a render first; must not throw)
  await page.click('[data-testid=fxtab-shape]');
  await page.click('[data-testid=fx-on-reverse]');
  await page.waitForTimeout(1200); // the panel's own preview note (A4, 0.7 s) is over
  const live = await H(page, async () => {
    const H = window.__432, t = H.getProject().tracks.find((x) => x.kind === 'synth');
    await H.engine.noteOn(t.id, 69, 0.8); const n = H.engine.liveVoiceCount(); H.engine.noteOff(t.id, 69); return n;
  });
  ok('Live keys play through the track’s FX (Vibrato + Reverse) without errors', live === 1, `live voices ${live}`);

  // audio track: the panel is there too
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'audio'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument' }); });
  await page.click('[data-testid=fxtab-space]');
  await page.click('[data-testid=fx-on-echo]');
  const afx = await H(page, () => (window.__432.getProject().tracks.find((x) => x.kind === 'audio').soundFx ?? []).map((f) => f.type));
  ok('Audio tracks have the same FX panel (Echo switched on for every clip)', afx.join(',') === 'echo', afx.join(','));
  ok('No page errors during Stage 22', errors.length === 0, errors.slice(0, 3).join(' | '));
};
