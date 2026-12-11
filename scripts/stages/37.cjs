// Stage 37 (post-release; BUILD_PROGRESS Stage 39): ◀ ▶ beside an instrument's sound library switch the track to the
// previous / next sound (category tab follows, it plays when stopped); after ◀ ▶ or a double-click, ← → browse too.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[37] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.click('[data-testid=add-bells]');
  await page.waitForFunction(() => window.__432.getProject().tracks.some((t) => t.synth?.role === 'bells'));
  const tid = await H(page, () => window.__432.getProject().tracks.find((t) => t.synth?.role === 'bells').id);
  await H(page, (id) => window.__432.ui.set({ selectedTrackId: id, editorTab: 'instrument' }), tid);
  await page.waitForSelector('[data-testid=sound-next]');
  const preset = () => H(page, (id) => window.__432.getProject().tracks.find((t) => t.id === id).synth.preset, tid);
  const order = await H(page, () => window.__432.bellSounds().map((x) => x.key));
  const step = async (fn) => { const b = await preset(); await fn(); await page.waitForFunction(({ id, b }) => window.__432.getProject().tracks.find((t) => t.id === id).synth.preset !== b, { id: tid, b }, { timeout: 15000 }).catch(() => {}); return preset(); };
  const p0 = await preset(), i0 = order.indexOf(p0);
  const r = { next: await step(() => page.click('[data-testid=sound-next]')) };
  r.keptShown = await page.$eval('.synthsounds .soundpad.kept', (b) => b.dataset.testid).catch(() => null);
  r.right = await step(() => page.keyboard.press('ArrowRight'));
  r.left = await step(() => page.keyboard.press('ArrowLeft'));
  r.prev = await step(() => page.click('[data-testid=sound-prev]'));
  r.hint = await page.isVisible('[data-testid=sound-browse-hint]');
  const at = (k) => order[(i0 + k + order.length) % order.length];
  ok('◀ ▶ switch the track to the next / previous sound in the library (its category tab follows, the pad shows as in use); → ← do the same once browsing',
    r.next === at(1) && r.right === at(2) && r.left === at(1) && r.prev === p0 && !!r.keptShown && r.hint, JSON.stringify({ p0, i0, r, want: [at(1), at(2)] }));

  // Esc stops: the arrow keys go back to the playhead; a double-click on a sound starts browsing again from it
  const ph0 = await H(page, () => window.__432.ui.get().playhead);
  await page.keyboard.press('Escape'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
  const afterEsc = await preset(), phMoved = (await H(page, () => window.__432.ui.get().playhead)) !== ph0;
  const pads = await page.$$eval('.synthsounds .soundpad:not(.empty)', (b) => b.map((x) => x.dataset.testid));
  const target = pads.find((x) => x !== r.keptShown);
  await page.dblclick(`[data-testid="${target}"]`);
  await page.waitForFunction((b) => document.querySelector('.synthsounds .soundpad.kept')?.dataset.testid !== b, r.keptShown, { timeout: 15000 }).catch(() => {});
  const kept2 = await preset();
  const after = await step(() => page.keyboard.press('ArrowRight'));
  ok('Esc gives the arrows back to the playhead; double-clicking a sound keeps it and → then steps on from there',
    afterEsc === p0 && phMoved && order.indexOf(after) === (order.indexOf(kept2) + 1) % order.length, JSON.stringify({ afterEsc, phMoved, target, kept2, after }));
  ok('No page errors during Stage 37', errors.length === 0, errors.slice(0, 3).join(' | '));
};
