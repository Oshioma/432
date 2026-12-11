// Stage 36 (post-release; BUILD_PROGRESS Stage 38): double-click a clip to loop it (several selected: all of them);
// play starts at the loop; the same double-click again turns the loop off. The loop button shows the classic loop sign.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[36] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(page, () => {
    const { commit, getProject, ui } = window.__432; const d = getProject().tracks.find((t) => t.kind === 'drums');
    const clip = (id, start, length) => ({ id, type: 'drums', trackId: d.id, name: id, start, length, steps: d.drums.pads.map(() => new Array(16).fill(0)), patternOffset: 0 });
    commit((x) => { x.clips.push(clip('Verse', 8, 8), clip('Hook', 24, 4)); x.loop = { enabled: false, start: 0, end: 16 }; });
    ui.set({ pxPerBeat: 30, selectedClipIds: [], playhead: 0 });
  });
  const loop = () => H(page, () => ({ ...window.__432.getProject().loop, ph: window.__432.ui.get().playhead }));
  await page.dblclick('[data-testid="clip-Verse"]');
  await page.waitForFunction(() => window.__432.ui.get().playing, null, { timeout: 5000 }).catch(() => {});
  const l1 = await loop(), playing1 = await H(page, () => window.__432.ui.get().playing);
  await page.waitForTimeout(600);
  const ph1 = await H(page, () => window.__432.ui.get().playhead);
  const btnOn = await page.$eval('[data-testid=loop]', (b) => b.classList.contains('on'));
  ok('Double-clicking a clip loops it and starts playing: loop on, region = the clip, from its start, the playhead moving inside it; the loop button lights up',
    l1.enabled && l1.start === 8 && l1.end === 16 && l1.ph >= 7.5 && l1.ph < 9 && playing1 && ph1 > 8 && ph1 < 16 && btnOn, JSON.stringify({ l1, playing1, ph1, btnOn }));

  await page.dblclick('[data-testid="clip-Verse"]');
  const l2 = await loop(), stillPlaying = await H(page, () => window.__432.ui.get().playing);
  await page.keyboard.press('Space'); await page.waitForFunction(() => !window.__432.ui.get().playing);
  // two clips selected: the loop covers both
  await H(page, () => window.__432.ui.set({ selectedClipIds: ['Verse', 'Hook'] }));
  await page.dblclick('[data-testid="clip-Hook"]');
  const l3 = await loop();
  await page.keyboard.press('Control+KeyZ');
  const l4 = await loop();
  ok('The same double-click again turns the loop off; with two clips selected the loop spans both; Undo restores the loop before',
    !l2.enabled && l2.start === 8 && stillPlaying && l3.enabled && l3.start === 8 && l3.end === 28 && !l4.enabled && l4.end === 16, JSON.stringify({ l2, stillPlaying, l3, l4 }));

  const icon = await page.$eval('[data-testid=loop]', (b) => ({ svg: !!b.querySelector('svg[data-testid=loop-icon]'), paths: b.querySelectorAll('path').length, text: b.textContent.trim() }));
  ok('The loop button shows the classic loop sign (two chasing arrows), not a refresh arrow', icon.svg && icon.paths === 4 && icon.text === '', JSON.stringify(icon));
  await page.locator('[data-testid=loop]').screenshot({ path: require('path').join(process.env.SHOT_DIR || '/tmp', 'loop-button.png') }).catch(() => {});
  ok('No page errors during Stage 36', errors.length === 0, errors.slice(0, 3).join(' | '));
};
