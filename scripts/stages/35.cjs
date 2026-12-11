// Stage 35 (post-release; BUILD_PROGRESS Stage 37): timeline navigation — Ctrl/Cmd + wheel (and pinch) zooms around
// the pointer; Shift+Z / ⤢ zooms to the selected clips or the whole song; Follow: Page / Smooth / Off (Shift+F),
// remembered on this device.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[35] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(page, () => {
    const { commit, getProject, ui } = window.__432; const d = getProject().tracks.find((t) => t.kind === 'drums');
    const clip = (id, start, length) => ({ id, type: 'drums', trackId: d.id, name: id, start, length, steps: d.drums.pads.map(() => new Array(16).fill(0)), patternOffset: 0 });
    commit((x) => { x.clips.push(clip('A', 0, 8), clip('B', 64, 8), clip('C', 120, 8)); });
    ui.set({ pxPerBeat: 30, selectedClipIds: [] });
  });
  const arr = page.locator('[data-testid=arrangement]');
  const state = () => H(page, () => { const el = document.querySelector('[data-testid=arrangement]'); return { ppb: window.__432.ui.get().pxPerBeat, sl: el.scrollLeft, w: el.clientWidth }; });
  const HW = await page.$eval('.ruler .corner', (c) => c.getBoundingClientRect().width);
  const ab = await arr.boundingBox();

  // Ctrl + wheel at a point: zooms in and the beat under the pointer stays under it
  const px = ab.x + HW + 300, py = ab.y + 120;
  const s0 = await state();
  const beatAt = (s) => (s.sl + (px - ab.x - HW)) / s.ppb;
  const b0 = beatAt(s0);
  await page.mouse.move(px, py);
  await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
  await page.waitForFunction((p) => window.__432.ui.get().pxPerBeat > p, s0.ppb);
  await page.waitForTimeout(150);
  const s1 = await state();
  // plain wheel does not zoom
  await page.mouse.wheel(0, 200); await page.waitForTimeout(150);
  const s1b = await state();
  ok('Ctrl + scroll zooms in around the pointer (the beat under it stays put); a plain scroll does not zoom',
    s1.ppb > s0.ppb * 1.5 && Math.abs(beatAt(s1) - b0) < 0.5 && s1b.ppb === s1.ppb, JSON.stringify({ s0, s1, b0: b0.toFixed(2), b1: beatAt(s1).toFixed(2), s1b: s1b.ppb }));

  // Shift+Z with nothing selected: the whole song fits; with clip B selected: B fills the view
  await page.mouse.click(ab.x + 20, ab.y + ab.height - 10).catch(() => {});
  await H(page, () => window.__432.ui.set({ selectedClipIds: [] }));
  await page.keyboard.press('Shift+KeyZ'); await page.waitForTimeout(150);
  const f1 = await state();
  const songFits = 128 * f1.ppb <= f1.w - HW && 128 * f1.ppb > (f1.w - HW) * 0.8 && f1.sl < 20;
  await H(page, () => window.__432.ui.set({ selectedClipIds: ['B'] }));
  await page.click('[data-testid=zoom-fit]'); await page.waitForTimeout(150);
  const f2 = await state();
  const bLeft = 64 * f2.ppb - f2.sl, bRight = 72 * f2.ppb - f2.sl;
  ok('Shift+Z fits the whole song; with a clip selected, ⤢ Fit zooms to that clip (it fills the view)',
    songFits && bLeft >= 0 && bLeft < 40 && bRight <= f2.w - HW && bRight > (f2.w - HW) * 0.8, JSON.stringify({ f1, songFits, f2, bLeft: Math.round(bLeft), bRight: Math.round(bRight) }));

  // Follow: Page by default; Smooth keeps the playhead a third of the way in; Off leaves the view alone
  await H(page, () => window.__432.ui.set({ selectedClipIds: [], pxPerBeat: 30 }));
  await page.waitForTimeout(100);
  const def = await page.$eval('[data-testid=follow-mode]', (s) => s.value);
  await page.selectOption('[data-testid=follow-mode]', 'smooth');
  await H(page, () => { document.querySelector('[data-testid=arrangement]').scrollLeft = 0; window.__432.ui.set({ playing: true, playhead: 40 }); });
  await page.waitForTimeout(100);
  const sm = await state();
  const smoothOk = Math.abs((40 * 30 - sm.sl) - (sm.w - HW) * 0.3) < 4;
  await page.keyboard.press('Shift+KeyF');
  const offMode = await H(page, () => window.__432.ui.get().follow);
  await H(page, () => { document.querySelector('[data-testid=arrangement]').scrollLeft = 0; window.__432.ui.set({ playhead: 90 }); });
  await page.waitForTimeout(100);
  const off = await state();
  await page.keyboard.press('Shift+KeyF');
  const backOn = await H(page, () => window.__432.ui.get().follow);
  await H(page, () => window.__432.ui.set({ playing: false, playhead: 0 }));
  await page.reload(); await page.waitForSelector('[data-testid=follow-mode]');
  const kept = await page.$eval('[data-testid=follow-mode]', (s) => s.value);
  ok('Follow: Page by default; Smooth keeps the playhead a third of the way in; Shift+F turns it off (view stays put) and back on to Smooth; remembered after a reload',
    def === 'page' && smoothOk && offMode === 'off' && off.sl === 0 && backOn === 'smooth' && kept === 'smooth', JSON.stringify({ def, sm, smoothOk, offMode, off: off.sl, backOn, kept }));
  await page.selectOption('[data-testid=follow-mode]', 'page'); // leave the default for other stages
  ok('No page errors during Stage 35', errors.length === 0, errors.slice(0, 3).join(' | '));
};
