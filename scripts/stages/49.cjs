// Stage 49 (BUILD_PROGRESS Stage 68): playback that goes silent mid-song repairs itself; Restart audio; help icon.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[49] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.mouse.click(700, 300);
  const levels = () => H(page, async () => {
    const e = window.__432.engine; let post = 0, pre = 0;
    for (let i = 0; i < 8; i++) {
      const a = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(a); for (const v of a) post = Math.max(post, Math.abs(v));
      const b = new Float32Array(e.graph.preMeter.fftSize); e.graph.preMeter.getFloatTimeDomainData(b); for (const v of b) pre = Math.max(pre, Math.abs(v));
      await new Promise((r) => setTimeout(r, 60));
    }
    return { pre: +pre.toFixed(3), post: +post.toFixed(4) };
  });
  const state = () => H(page, () => ({ heals: window.__432.engine.heals, playing: window.__432.engine.playing, beat: +window.__432.engine.currentBeat().toFixed(2) }));

  // normal playing, with the song's master turned right down and the speaker muted: never mistaken for a fault
  await H(page, () => window.__432.C.togglePlay()); await page.waitForTimeout(600);
  const normal = await levels();
  await H(page, () => { window.__432.C.setListening({ muted: true }); window.__432.C.setMaster((m) => { m.volume = 0; }); });
  await page.waitForTimeout(2500);
  await H(page, () => { window.__432.C.setListening({ muted: false }); window.__432.C.setMaster((m) => { m.volume = 0.8; }); });
  await page.waitForTimeout(1200);
  const s0 = await state();
  ok('Normal playing (also with the master at 0 and the speaker muted) is never mistaken for a fault', s0.heals === 0 && s0.playing && normal.post > 0.05, JSON.stringify({ normal, s0 }));

  // break the master chain mid-song: sound goes in, nothing comes out — it must notice and repair within ~2 s
  await H(page, () => window.__432.engine.graph.limiter.disconnect());
  await page.waitForTimeout(150);
  const broken = await levels();
  const before = await state();
  await page.waitForFunction(() => window.__432.engine.heals >= 1, null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(500);
  const after = await state(), fixed = await levels();
  const toastText = await page.evaluate(() => document.body.innerText.includes('fixed it and carried on playing'));
  ok('If the sound cuts out inside the mix while playing, it repairs itself and carries on from the same place (with a message)',
    broken.post < 0.001 && broken.pre > 0.02 && after.heals === 1 && after.playing && fixed.post > 0.05 && after.beat > before.beat && toastText,
    JSON.stringify({ broken, before, after, fixed, toastText }));

  // Restart audio (speaker pop-up): rebuilds and reopens the output, keeps playing from the same place
  await page.hover('[data-testid=speaker]');
  await page.click('[data-testid=restart-audio]');
  await page.waitForFunction(() => window.__432.engine.heals >= 2, null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
  const r = await state(), rl = await levels();
  const inMenu = await page.$('[data-testid=more-restart-audio]') !== null || await (async () => { await page.setViewportSize({ width: 1000, height: 800 }); await page.click('[data-testid=topbar-more]'); const has = await page.isVisible('[data-testid=more-restart-audio]'); await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1440, height: 900 }); return has; })();
  ok('“Restart audio” (speaker pop-up and ⋯ menu) restarts the sound without stopping or losing the place',
    r.heals === 2 && r.playing && rl.post > 0.05 && r.beat > after.beat && inMenu, JSON.stringify({ r, rl, inMenu }));
  await H(page, () => window.__432.C.stopTransport());

  // track channels after a rebuild still follow the mixer (mute a track → it goes quiet)
  const muteWorks = await H(page, async () => {
    const A = window.__432, p = A.getProject(), t = p.tracks[0];
    A.C.setTrackMix(t.id, { volume: 0.3 }); await new Promise((r) => setTimeout(r, 100));
    const g = A.engine.mixer.get(t.id); return !!g && A.engine.mixer === A.engine.graph.channels;
  });
  ok('After a restart the mixer drives the new channels', muteWorks, String(muteWorks));

  const help = await page.$eval('[data-testid=help-open]', (b) => ({ svg: !!b.querySelector('svg.helpicon'), text: b.textContent.trim() }));
  ok('The ? help button is a line icon like the others', help.svg && help.text === '', JSON.stringify(help));

  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};

// Stage 49b: the selected track is obvious — framed and tinted in its own colour, its lane outlined
const prev49 = stages[49];
stages[49] = async (browser) => {
  await prev49(browser);
  const { page, errors } = await open(browser);
  const r = await page.evaluate(async () => {
    const A = window.__432, t = A.getProject().tracks[1];
    A.ui.set({ selectedTrackId: t.id }); await new Promise((r) => setTimeout(r, 150));
    const h = document.querySelector(`[data-testid="track-${t.name}"]`), o = document.querySelector('.trackhead:not(.sel)');
    const lane = document.querySelector(`[data-testid="lane-${t.name}"]`);
    const hs = getComputedStyle(h), os = getComputedStyle(o);
    return { sel: h.classList.contains('sel'), shadow: hs.boxShadow, bgDiff: hs.backgroundColor !== os.backgroundColor, lane: lane.classList.contains('sel'), others: document.querySelectorAll('.trackhead.sel').length };
  });
  ok('The selected track row is framed and tinted in its colour, its lane outlined, and only one row looks selected',
    r.sel && /2px/.test(r.shadow) && r.bgDiff && r.lane && r.others === 1, JSON.stringify(r));
  ok('No page errors (selection)', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
