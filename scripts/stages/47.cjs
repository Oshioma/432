// Stage 47 (BUILD_PROGRESS Stage 65): R records straight away on the selected track (no need to press ● first), and
// while recording, the take grows on the timeline and each note from the MIDI keyboard appears the moment it's played.
// MIDI is simulated through the app's own handler.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[47] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.mouse.click(700, 300);
  // a keys track selected, nothing armed, playhead at bar 3 (away from the demo's clips)
  const keys = await H(page, () => {
    const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'synth');
    H.commit((d) => { d.tracks.forEach((x) => { x.armed = false; }); d.loop.enabled = false; if (d.recording) d.recording.countInBars = 0; });
    H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], playhead: 8 });
    return { id: t.id, name: t.name, clips: H.getProject().clips.filter((c) => c.trackId === t.id).length };
  });
  await H(page, () => document.activeElement?.blur());
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__432.ui.get().recording, null, { timeout: 10000 });
  const armed = await H(page, (id) => window.__432.getProject().tracks.find((x) => x.id === id).armed, keys.id);
  const toastText = (await page.locator('.toast', { hasText: 'Recording on' }).allTextContents()).join(' ');
  await page.waitForSelector(`[data-testid="live-take-${keys.name}"]`);
  const w0 = await page.$eval(`[data-testid="live-take-${keys.name}"]`, (e) => e.getBoundingClientRect().width);

  // play three notes; after each, the live take shows it straight away
  const counts = [];
  for (const note of [60, 64, 67]) {
    await H(page, (n) => window.__432.C.handleMidi({ type: 'on', note: n, velocity: 0.8 }), note);
    await page.waitForTimeout(120);
    counts.push(+(await page.getAttribute(`[data-testid="live-take-${keys.name}"]`, 'data-notes')));
    await page.waitForTimeout(150);
    await H(page, (n) => window.__432.C.handleMidi({ type: 'off', note: n, velocity: 0 }), note);
    await page.waitForTimeout(250);
  }
  const w1 = await page.$eval(`[data-testid="live-take-${keys.name}"]`, (e) => e.getBoundingClientRect().width);
  const label = (await page.textContent(`[data-testid="live-take-${keys.name}"] .label`)).trim();
  // the drawn notes really are on the canvas (white marks)
  const painted = await page.$eval(`[data-testid="live-take-${keys.name}"] canvas`, (cv) => {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] > 200) n++; return n;
  });
  await page.screenshot({ path: require('path').join(process.argv[4] ?? '/tmp/claude-0/s/067055714671/scratchpad/tr', 'stage47-live-take.png') });
  ok('R with nothing armed arms the selected track and records (and says so); each MIDI note shows on the timeline as it is played; the take grows with the playhead',
    armed && /Recording on/.test(toastText) && counts.join(',') === '1,2,3' && w1 > w0 + 10 && /3 notes/.test(label) && painted > 20,
    `armed ${armed} · “${toastText.trim()}” · notes shown ${counts.join(',')} · width ${Math.round(w0)} → ${Math.round(w1)} px · “${label}” · ${painted} px painted`);

  // R again stops: the live take goes and the real clip with the three notes is in its place
  await page.keyboard.press('r');
  await page.waitForFunction(() => !window.__432.ui.get().recording);
  await H(page, () => window.__432.recordingSettled());
  const after = await H(page, (id) => { const p = window.__432.getProject(); const c = p.clips.filter((x) => x.trackId === id && x.name === 'Recorded MIDI'); return { n: c.length, notes: c[0]?.notes.map((x) => x.pitch).join(',') }; }, keys.id);
  const liveGone = (await page.locator(`[data-testid="live-take-${keys.name}"]`).count()) === 0;
  ok('R again stops: the live take is replaced by the recorded clip with the same notes', after.n === 1 && after.notes === '60,64,67' && liveGone, JSON.stringify({ after, liveGone }));

  // drums: hits appear on their pad rows
  const drums = await H(page, () => {
    const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums');
    H.commit((d) => d.tracks.forEach((x) => { x.armed = false; }));
    H.ui.set({ selectedTrackId: t.id, playhead: 16 }); return t.name;
  });
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__432.ui.get().recording);
  for (const n of [36, 38, 42]) { await H(page, (n) => window.__432.C.handleMidi({ type: 'on', note: n, velocity: 0.9 }), n); await page.waitForTimeout(100); await H(page, (n) => window.__432.C.handleMidi({ type: 'off', note: n, velocity: 0 }), n); await page.waitForTimeout(150); }
  const dn = +(await page.getAttribute(`[data-testid="live-take-${drums}"]`, 'data-notes'));
  await page.keyboard.press('r');
  await page.waitForFunction(() => !window.__432.ui.get().recording);
  ok('On a drum track the hits show on the timeline as they are played too', dn === 3, `${dn} hits shown`);

  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
