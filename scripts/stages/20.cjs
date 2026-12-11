// Stage 20 (post-release): one Drums page — a drum track has a single editor tab (no separate step-sequencer and
// instrument pages). Kit menu on top; the grid's rows choose the drum; its sounds on the right with the settings
// folded under Adjust; with no clip the grid is greyed and rows can still be chosen; “Add a clip” makes a one-bar pattern; the loop slicer folds.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[20] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.waitForFunction(() => window.__432?.getProject()?.clips.some((c) => c.type === 'drums'));
  await H(page, () => { const H = window.__432; const c = H.getProject().clips.find((x) => x.type === 'drums'); H.ui.set({ selectedClipIds: [c.id], selectedTrackId: c.trackId, editorTab: 'clip', drumAdjust: false, drumSlicer: null, drumPad: 0 }); });
  await page.waitForSelector('[data-testid=drums-page]');
  const tabs = await page.$$eval('.editor-tabs .tab', (b) => b.map((x) => x.textContent.trim()));
  const parts = await H(page, () => ['kit-select', 'pad-sounds', 'step-0-0', 'pad-mute-0'].map((t) => !!document.querySelector(`[data-testid=${t}]`)));
  ok('A drum clip opens one Drums page: kit menu, pattern grid, M/S and the sound browser together; no separate Instrument tab',
    tabs.join(',') === 'Drums,Effects,Mixer,Tuner' && parts.every(Boolean), `${tabs.join(' | ')} · ${parts}`);

  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
  const same = await H(page, () => !!document.querySelector('[data-testid=drums-page]') && [...document.querySelectorAll('.editor-tabs .tab')].map((x) => x.textContent.trim()).join(','));
  ok('The old Instrument route for a drum track shows the same page', same === 'Drums,Effects,Mixer,Tuner', String(same));

  await page.click('[data-testid=padsel-1]');
  const head = await page.textContent('.drumside .drumhead b');
  const chips = await page.$$eval('[data-testid=pad-sounds] .soundcats .chip', (b) => b.map((x) => x.textContent.trim()));
  ok('Clicking a row name chooses that drum: its name and its own sound categories on the right', head === 'Snare' && chips[0] === 'Studio' && chips.includes('Lo-fi'), `${head} · ${chips.join(',')}`);

  const closed = await H(page, () => !document.querySelector('[data-testid=pad-pitched]'));
  await page.click('[data-testid=pad-adjust]');
  await page.waitForSelector('[data-testid=pad-pitched]');
  await page.click('[data-testid=padsel-0]');
  const stillOpen = await H(page, () => !!document.querySelector('[data-testid=pad-pitched]') && document.querySelector('.drumside .drumhead b').textContent);
  await page.click('[data-testid=pad-adjust]');
  const closedAgain = await H(page, () => !document.querySelector('[data-testid=pad-pitched]'));
  ok('Settings are folded under Adjust; open, they stay open while choosing other drums; close again', closed && stillOpen === 'Kick' && closedAgain, `${closed} ${stillOpen} ${closedAgain}`);

  // no clip: greyed grid + Add a clip
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument', playhead: 5 }); });
  await page.waitForSelector('[data-testid=drums-add-clip]');
  const disabled = await page.$eval('[data-testid=step-0-0]', (b) => b.disabled);
  await page.click('[data-testid=padsel-2]', { timeout: 3000 }); // row names stay clickable under the “Add a clip” overlay
  const chosen = await page.textContent('.drumside .drumhead b');
  await page.click('[data-testid=drums-add-clip]');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 1);
  const c = await H(page, () => { const H = window.__432; const c = H.getProject().clips[0]; return { type: c.type, start: c.start, length: c.length, sel: H.ui.get().selectedClipIds[0] === c.id }; });
  await page.click('[data-testid=step-0-0]');
  const hit = await H(page, () => window.__432.getProject().clips[0].steps[0][0]);
  ok('With no clip the grid is greyed; “Add a clip” makes a one-bar drum clip at the playhead’s bar and the grid edits it',
    disabled && chosen === 'Clap' && c.type === 'drums' && c.start === 4 && c.length === 4 && c.sel && hit === 1, `${disabled} ${JSON.stringify(c)} step ${hit}`);

  const s0 = await page.locator('text=Load loop to slice…').count();
  await page.click('[data-testid=slicer-toggle]');
  await page.waitForSelector('text=Load loop to slice…');
  ok('The loop slicer is folded until asked for', s0 === 0, '');
  ok('No page errors during Stage 20', errors.length === 0, errors.slice(0, 3).join(' | '));
};
