// Stage 7 (post-release fixes): drum pitch on the 432 grid, and the pre-export tuning check.
const { stages, open, ok, wavBuf, sine } = require('../stages.cjs');

const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[7] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => d.accept());
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);

  // ---- whole-song badge on the A4 = 432 Hz pill
  const badge = () => H(page, () => { const b = document.querySelector('[data-testid=badge432]'); return { state: b.dataset.state, text: b.textContent.trim() }; });
  const b0 = await badge();
  await H(page, () => { const H = window.__432; const d = H.getProject().tracks.find((x) => x.kind === 'drums'); H.commit((p) => { const steps = d.drums.pads.map(() => Array(16).fill(0)); steps[0][0] = 1; steps[1][4] = 1; p.clips.push({ id: 'beat', type: 'drums', trackId: d.id, start: 0, length: 4, name: 'Beat', steps, patternOffset: 0 }); }); });
  const b1 = await badge();
  ok('Song badge: empty song is neutral; a new kit puts the whole song at 432 straight away', b0.state === 'empty' && b1.state === 'ok' && /✓A4 = 432 Hz· whole song/.test(b1.text), `${JSON.stringify(b0)} → ${JSON.stringify(b1)}`);
  // an older saved kit: kick and snare unpitched at their designed pitch (off the 432 grid)
  await H(page, () => window.__432.commit((p) => { p.tracks.find((x) => x.kind === 'drums').drums.pads.forEach((x) => { if (x.voice === 'kick' || x.voice === 'snare') x.pitched = false; }); }));
  const b2 = await badge();
  await page.click('[data-testid=badge432]');
  await page.waitForSelector('.dialog [data-testid=tuning-check]');
  const listed = await page.$$eval('.dialog [data-testid=tuning-issue]', (els) => els.map((e) => e.textContent.trim().split(' on ')[0]));
  ok('Off-grid beats turn it amber (“2 to check”); clicking opens the Tuning View listing them', b2.state === 'check' && /2 to check/.test(b2.text) && listed.join(',') === 'Kick,Snare', `${JSON.stringify(b2)} · listed ${listed.join(', ')}`);
  await page.click('.dialog [data-testid=fix-all]');
  await page.waitForSelector('.dialog [data-testid=tuning-check-ok]');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /Whole song at A4 = 432 Hz/.test(t.textContent)), null, { timeout: 3000 }).catch(() => {});
  const b3 = await badge();
  const songToast = await H(page, () => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));
  await page.screenshot({ path: require('path').join(require('../stages.cjs').outDir, 'stage7-song-badge.png'), clip: await page.locator('[data-testid=badge432]').boundingBox().then((b) => ({ x: b.x - 260, y: Math.max(0, b.y - 12), width: b.width + 272, height: b.height + 24 })) });
  ok('Fix all in the Tuning View snaps them: badge green again with “✓ Whole song at A4 = 432 Hz”', b3.state === 'ok' && /Whole song at A4 = 432 Hz/.test(songToast), `${JSON.stringify(b3)} · ${songToast}`);
  await page.keyboard.press('Escape');
  // back to the older kit for the pad-panel checks below
  await H(page, () => window.__432.commit((p) => { p.clips = []; p.tracks.find((x) => x.kind === 'drums').drums.pads.forEach((x) => { if (x.voice === 'kick' || x.voice === 'snare') { x.pitched = false; x.rootNote = x.voice === 'kick' ? 36 : 38; } }); }));

  // body frequency of one hit of pad `i` on the drum track, measured on the offline render (same engine as export)
  const kickHz = (i) => H(page, async (pad) => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'drums');
    const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[pad][0] = 1;
    P.clips = [{ id: 'k', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'k', steps, patternOffset: 0 }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.solo = false; });
    P.loop.enabled = false;
    const b = await H.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
    const d = b.getChannelData(0), sr = b.sampleRate, s = Math.round(0.16 * sr), n = Math.round(0.12 * sr);
    // low-frequency pitch: best normalised autocorrelation lag between 25 and 250 Hz, refined parabolically
    const x = d.subarray(s, s + n + Math.ceil(sr / 25));
    let best = 0, bestR = -1; const r = [];
    for (let lag = Math.floor(sr / 250); lag <= Math.ceil(sr / 25); lag++) {
      let num = 0, e1 = 0, e2 = 0;
      for (let k = 0; k < n; k++) { num += x[k] * x[k + lag]; e1 += x[k] * x[k]; e2 += x[k + lag] * x[k + lag]; }
      r[lag] = num / Math.sqrt(e1 * e2 + 1e-12);
      if (r[lag] > bestR) { bestR = r[lag]; best = lag; }
    }
    // avoid sub-octave errors: take the shortest lag whose correlation is almost as strong as the best
    for (let lag = Math.floor(sr / 250); lag < best; lag++) if (r[lag] >= 0.97 * bestR && r[lag] >= (r[lag - 1] ?? -1) && r[lag] >= (r[lag + 1] ?? -1)) { best = lag; bestR = r[lag]; break; }
    const a = r[best - 1] ?? bestR, c = r[best + 1] ?? bestR, den = a - 2 * bestR + c;
    return sr / (best + (den ? 0.5 * (a - c) / den : 0));
  }, i);

  // ---- synth kick: hint, tick → nearest note (G1), sound barely moves; Match song key
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument', drumAdjust: true }); });
  await page.waitForSelector('[data-testid=pad-pitch-hint]');
  const hint = await page.textContent('[data-testid=pad-pitch-hint]');
  ok('Unpitched kick shows its designed pitch and the closest 432 note', /48 Hz/.test(hint) && /G1 \(48\.11 Hz\)/.test(hint), hint.trim());
  const kitBefore = await page.textContent('[data-testid=kit-not-432]');
  ok('Kit badge lists the beats not yet at 432 (Electronic kit: Kick, Snare)', /2 beats not at 432: Kick, Snare/.test(kitBefore), kitBefore.trim());
  const before = await kickHz(0);
  await page.check('[data-testid=pad-pitched]');
  const confirm1 = await page.textContent('[data-testid=pad-432]');
  const kitMid = await page.textContent('[data-testid=kit-not-432]');
  ok('Clicking Pitched shows “✓ on 432 · G1” beside it; the badge now lists only Snare', /✓ on 432 · G1/.test(confirm1) && /1 beat not at 432: Snare/.test(kitMid), `${confirm1} | ${kitMid.trim()}`);
  const pad0 = await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); return t.drums.pads[0]; });
  const after = await kickHz(0);
  ok('Ticking Pitched starts at the nearest note (G1), so the kick sounds the same but sits on the 432 grid',
    pad0.pitched && pad0.rootNote === 31 && pad0.tuneCents === 0 && Math.abs(after - 48.11) < 0.6 && Math.abs(before - 48) < 0.6,
    `root ${pad0.rootNote} · measured ${before.toFixed(2)} Hz → ${after.toFixed(2)} Hz (G1 = 48.11)`);
  await H(page, () => window.__432.commit((d) => { d.key = { tonic: 2, mode: 'minor' }; })); // D minor
  await page.click('[data-testid=pad-match-key]');
  const matched = await H(page, () => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].rootNote);
  const mHz = await kickHz(0);
  ok('Match song key (D minor) moves the kick to the nearest D: D1 (36.04 Hz; D2 is further away)', matched === 26 && Math.abs(mHz - 36.04) < 0.6, `root ${matched} · ${mHz.toFixed(2)} Hz`);
  await page.uncheck('[data-testid=pad-pitched]');
  ok('Unticking returns the kick to its designed 48 Hz', Math.abs((await kickHz(0)) - 48) < 0.6);
  await page.click('[data-testid=kit-snap]');
  await page.waitForSelector('[data-testid=kit-432]');
  const snap = await H(page, () => ({ pads: window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads.slice(0, 2).map((p) => [p.name, p.pitched, p.rootNote, p.tuneCents]), toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '), badge: document.querySelector('[data-testid=kit-432]').textContent }));
  const kickAfterSnap = await kickHz(0);
  ok('Snap all puts every beat on the 432 grid without changing the sound, and confirms “All beats at 432”',
    /✓ All beats at 432/.test(snap.badge) && /All beats on .* are at A4 = 432 Hz/.test(snap.toast) && Math.abs(kickAfterSnap - 48.11) < 0.6 && snap.pads[1][1] === true && snap.pads[1][2] === 54 && snap.pads[1][3] === 0, // snare 185 Hz → nearest F#3 (181.6 Hz, 32 ¢); its body is mostly noise, so the setting is checked
    `${JSON.stringify(snap.pads)} · kick ${kickAfterSnap.toFixed(2)} Hz · snare → F#3 · ${snap.toast}`);
  await page.screenshot({ path: require('path').join(require('../stages.cjs').outDir, 'stage7-all-beats-432.png'), clip: await page.locator('.drumside').first().boundingBox().then((b) => ({ x: b.x - 10, y: b.y - 10, width: Math.max(b.width + 20, 520), height: b.height + 20 })) });

  // ---- acoustic kick now honours Pitched (it used to stay at 58 Hz whatever the checkbox said)
  await H(page, () => { const H = window.__432; H.C.setDrumKit(H.getProject().tracks.find((x) => x.kind === 'drums').id, 'Acoustic'); });
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].voice === 'akick');
  const akDefault = await H(page, () => { const k = window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0]; return [k.pitched, k.rootNote]; });
  ok('New Acoustic kit starts with its kick on the 432 grid (A#1)', akDefault[0] === true && akDefault[1] === 34, JSON.stringify(akDefault));
  await H(page, () => window.__432.commit((d) => { d.tracks.find((x) => x.kind === 'drums').drums.pads[0].pitched = false; }));
  const ak0 = await kickHz(0);
  await H(page, () => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[0]; p.pitched = true; p.rootNote = 33; p.tuneCents = 0; })); // A1 = 54 Hz
  const ak1 = await kickHz(0);
  ok('Acoustic kick follows its root note when Pitched (A1 = 54.00 Hz)', Math.abs(ak0 - 58) < 0.8 && Math.abs(ak1 - 54) < 0.8, `${ak0.toFixed(2)} Hz unpitched → ${ak1.toFixed(2)} Hz pitched A1`);
  await page.locator('[data-testid^=padsel-]', { hasText: /^Hat( ·|$)/ }).first().click();
  await page.waitForFunction(() => document.querySelector('.drumside b')?.textContent === 'Hat');
  const hatUi = await H(page, () => ({ disabled: document.querySelector('[data-testid=pad-pitched]')?.disabled, hint: document.querySelector('[data-testid=pad-pitch-hint]')?.textContent }));
  ok('Hi-hat has no definite pitch: checkbox disabled with an explanation', hatUi.disabled === true && /No definite pitch/.test(hatUi.hint ?? ''), JSON.stringify(hatUi));

  // ---- export tuning check: a 440 Hz sample imported (unknown source) blocks the one-click export until confirmed
  const wav = Array.from(wavBuf(sine(440, 1.5)));
  await H(page, async (bytes) => {
    const H = window.__432;
    const a = H.getProject().tracks.find((x) => x.kind === 'audio');
    H.ui.set({ selectedTrackId: a.id, playhead: 0, dialog: null });
    await H.C.importFiles([new File([new Uint8Array(bytes)], 'sample-440.wav', { type: 'audio/wav' })], { beat: 0 });
  }, wav);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'audio'));
  let downloaded = false; page.once('download', () => { downloaded = true; });
  await page.click('[data-testid=export]');
  await page.waitForSelector('[data-testid=tuning-check]', { timeout: 5000 }).catch(() => {});
  const issues = await page.$$eval('[data-testid=tuning-issue]', (els) => els.map((e) => e.textContent.trim()));
  await page.waitForTimeout(800);
  ok('Export WAV with an unconfirmed sample opens the tuning check instead of exporting', !downloaded && issues.length === 1 && /sample-440/.test(issues[0]), issues.join(' | '));
  await page.click('[data-testid=fix-all]');
  await page.waitForSelector('[data-testid=tuning-check-ok]');
  const clip = await H(page, () => { const c = window.__432.getProject().clips.find((x) => x.type === 'audio'); return { src: c.sourceTuning, conv: c.convert440 }; });
  const hz = await H(page, async () => {
    const H = window.__432; const P = H.getProject();
    const b = await H.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
    const d = b.getChannelData(0), sr = b.sampleRate, s = Math.round(0.3 * sr);
    return window.__432dsp.yin(d.subarray(s, s + 8192), sr).freq;
  });
  ok('Fix all converts it (440 → 432, measured in the export render)', clip.src === '440' && clip.conv && Math.abs(hz - 432) < 1, `${JSON.stringify(clip)} · ${hz.toFixed(2)} Hz`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-testid=exp-wav]')]);
  ok('With nothing left to fix, the export runs', /432Hz\.wav$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await page.keyboard.press('Escape');
  downloaded = false; page.once('download', () => { downloaded = true; });
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-testid=export]')]);
  ok('Top-bar Export WAV exports straight away once the song is all 432', !!dl2 && /432Hz\.wav$/.test(dl2.suggestedFilename()));

  ok('No page errors during Stage 7', errors.length === 0, errors.slice(0, 3).join(' | '));
};
