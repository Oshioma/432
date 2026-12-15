// Stage 53 (BUILD_PROGRESS Stage 74): recording audio draws the input's waveform on the timeline as it comes in.
// Uses Chrome's fake microphone (a steady beep), so the picture must fill in as the take grows.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[53] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.mouse.click(700, 300);
  const a = await H(page, () => {
    const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'audio');
    H.commit((d) => { d.tracks.forEach((x) => { x.armed = false; }); d.loop.enabled = false; if (d.recording) d.recording.countInBars = 0; });
    H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], playhead: 40 });
    return { id: t.id, name: t.name };
  });
  await H(page, () => document.activeElement?.blur());
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__432.ui.get().recording, null, { timeout: 10000 });
  const sel = `[data-testid="live-take-${a.name}"]`;
  await page.waitForSelector(sel, { timeout: 5000 });
  const snap = () => page.$eval(sel, (el) => {
    const cv = el.querySelector('canvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let px = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] > 200) px++;
    return { w: Math.round(el.getBoundingClientRect().width), points: +el.dataset.points, px };
  });
  await page.waitForTimeout(800); const s0 = await snap();
  await page.waitForTimeout(1200); const s1 = await snap();
  await page.screenshot({ path: require('path').join(process.argv[4] ?? '/tmp/claude-0/s/067055714671/scratchpad/tr', 'stage53-live-wave.png') });
  ok('While recording audio, the take on the timeline shows the waveform as it comes in, and it keeps growing',
    s0.points > 30 && s1.points > s0.points + 60 && s1.px > s0.px && s1.w > s0.w + 10 && s0.px > 50, JSON.stringify({ s0, s1 }));

  await page.keyboard.press('r');
  await page.waitForFunction(() => !window.__432.ui.get().recording);
  await H(page, () => window.__432.recordingSettled());
  const gone = (await page.locator(sel).count()) === 0;
  const clip = await H(page, (id) => window.__432.getProject().clips.some((c) => c.trackId === id && c.type === 'audio' && c.start >= 39), a.id);
  ok('Stopping swaps the live picture for the recorded clip', gone && clip, JSON.stringify({ gone, clip }));
  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
