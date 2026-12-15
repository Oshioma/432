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
  // the recorded file: auto-level puts its loudest moment at −3 dBFS (or leaves it, if already louder); the toast says by how much
  const saved = await H(page, async (id) => {
    const A = window.__432, c = A.getProject().clips.filter((x) => x.trackId === id && x.type === 'audio' && x.start >= 39).pop();
    const b = await A.getDecoded(c.assetId); let pk = 0; for (let ch = 0; ch < b.numberOfChannels; ch++) for (const v of b.getChannelData(ch)) pk = Math.max(pk, Math.abs(v));
    return { peakDb: +(20 * Math.log10(pk)).toFixed(2), toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ') };
  }, a.id);
  // the rule itself: a quiet take (peak −30 dBFS) comes up 27 dB → capped at +24; −20 → +17; silence-level noise and loud takes are left alone
  const rule = await H(page, () => {
    const A = window.__432, mk = (amp) => { const pcm = [new Float32Array(48000)]; for (let i = 0; i < pcm[0].length; i++) pcm[0][i] = amp * Math.sin(i / 10); return { wav: new Blob([]), startTime: 0, sampleRate: 48000, duration: 1, channels: 1, pcm }; };
    const r = (amp) => { const o = A.levelTake(mk(amp)); let pk = 0; for (const v of o.take.pcm[0]) pk = Math.max(pk, Math.abs(v)); return [+o.boostDb.toFixed(1), +(20 * Math.log10(pk)).toFixed(1)]; };
    return { db30: r(Math.pow(10, -30 / 20)), db20: r(0.1), noise: r(0.002), loud: r(0.9) };
  });
  ok('Auto-level: a quiet take is raised so its loudest moment is at −3 dBFS (at most +24 dB); background noise and loud takes are left alone; the toast says how much',
    saved.peakDb > -3.2 && saved.peakDb <= 0.01 && rule.db20[0] === 17 && rule.db20[1] === -3 && rule.db30[0] === 24 && rule.noise[0] === 0 && rule.loud[0] === 0 && (saved.peakDb > -2.5 || /levelled up/.test(saved.toast)),
    JSON.stringify({ saved, rule }));
  // switching it off in Recording setup keeps the take as it came in
  const off = await H(page, () => { const A = window.__432; A.C.setRecordingSettings((r) => { r.autoLevel = false; }); return A.C.recordingSettings().autoLevel; });
  ok('Auto-level can be switched off (Recording setup)', off === false, String(off));
  // takes start on a bar: from 2 beats into bar 11 it goes back to bar 11's start; half a beat before bar 12 it waits for bar 12
  const startAt = async (beat) => {
    await H(page, (b) => { const A = window.__432; A.C.setRecordingSettings((r) => { r.autoLevel = true; }); A.ui.set({ playhead: b }); document.activeElement?.blur(); }, beat);
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__432.ui.get().recording);
    await page.waitForTimeout(1500);
    await page.keyboard.press('r');
    await page.waitForFunction(() => !window.__432.ui.get().recording);
    await H(page, () => window.__432.recordingSettled());
    return H(page, () => { const c = window.__432.getProject().clips.find((x) => window.__432.ui.get().selectedClipIds.includes(x.id)); return c ? +c.start.toFixed(3) : null; });
  };
  const back = await startAt(82), on = await startAt(99.5);
  ok('Recording starts on a bar: back to the start of the bar, or on to the next if it is under a beat away', back === 80 && on === 100, JSON.stringify({ from82: back, from99_5: on }));
  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
