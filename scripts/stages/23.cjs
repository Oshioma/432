// Stage 23 (post-release): a drum kit keeps your edits while you're on the project. Switching kits stores the kit you
// leave (sounds, levels, effects); choosing it again brings them back; rows keep their mute; Reset kit goes back to
// the kit as it comes (and Undo undoes that); the kept edits are saved with the project (survive a reload).
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[23] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const show = () => H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'clip' }); });
  await show();
  const drums = () => H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums)));
  const kitIs = (k) => page.waitForFunction((k) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === k, k);
  const optText = (k) => page.$eval(`[data-testid=kit-select] option[value="${k}"]`, (o) => o.textContent);

  await page.selectOption('[data-testid=kit-select]', 'Electronic'); await kitIs('Electronic');
  const clean = !(await page.isVisible('[data-testid=kit-reset]')) && (await optText('Electronic')) === 'Electronic';

  // edit the snare: level, tuning, an effect; mute the kick row
  await H(page, () => window.__432.commit((d) => {
    const t = d.tracks.find((x) => x.kind === 'drums'); const s = t.drums.pads[1];
    s.gain = 1.3; s.tuneCents = 25; s.fx = [{ type: 'space', preset: 'Hall', params: { size: 0.7, damp: 0.45, predelay: 25, mix: 0.35 }, on: true }];
    t.drums.pads[0].mute = true;
  }));
  const marked = (await page.isVisible('[data-testid=kit-reset]')) && /edited/.test(await optText('Electronic'));
  ok('Editing a drum marks the kit “edited” and offers Reset kit', clean && marked, JSON.stringify({ clean, marked }));

  await page.selectOption('[data-testid=kit-select]', 'Acoustic'); await kitIs('Acoustic');
  let d = await drums();
  const acoustic = d.pads[1].voice === 'asnare' && !d.pads[1].fx && d.kitEdits?.Electronic?.[1].gain === 1.3 && d.pads[0].mute === true && !(await page.isVisible('[data-testid=kit-reset]'));
  ok('Switching to another kit keeps the edited kit on the project; the kick row stays muted', acoustic && /edited/.test(await optText('Electronic')),
    JSON.stringify({ snare: d.pads[1].voice, kept: Object.keys(d.kitEdits ?? {}), mute: d.pads[0].mute }));

  // the kept edits are saved with the project
  await H(page, () => window.__432.saveNow());
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks.some((t) => t.kind === 'drums'));
  await show();
  await page.selectOption('[data-testid=kit-select]', 'Electronic'); await kitIs('Electronic');
  d = await drums();
  const back = d.pads[1].gain === 1.3 && d.pads[1].tuneCents === 25 && d.pads[1].fx?.[0]?.type === 'space' && d.pads[0].mute === true && !d.kitEdits?.Electronic;
  ok('After a reload, choosing Electronic again brings the edits back (level, tuning, effect)', back, JSON.stringify({ gain: d.pads[1].gain, cents: d.pads[1].tuneCents, fx: d.pads[1].fx?.map((f) => f.type), kept: Object.keys(d.kitEdits ?? {}) }));

  await page.click('[data-testid=kit-reset]');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[1].gain !== 1.3);
  d = await drums();
  const reset = d.pads[1].tuneCents === 0 && !d.pads[1].fx && !(await page.isVisible('[data-testid=kit-reset]')) && d.pads[0].mute === true;
  await page.keyboard.press('Control+z');
  d = await drums();
  ok('Reset kit puts the kit back as it comes (rows keep their mute); Undo brings the edits back', reset && d.pads[1].gain === 1.3, JSON.stringify({ reset, undoGain: d.pads[1].gain }));

  // a recorded kit straight after loading is not "edited"
  await page.selectOption('[data-testid=kit-select]', 'Lo-fi Tape'); await kitIs('Lo-fi Tape');
  await page.waitForTimeout(300);
  ok('A kit just chosen is not marked edited (recorded Lo-fi Tape)', !(await page.isVisible('[data-testid=kit-reset]')) && /edited/.test(await optText('Electronic')), await optText('Lo-fi Tape'));
  ok('No page errors during Stage 23', errors.length === 0, errors.slice(0, 3).join(' | '));
};
