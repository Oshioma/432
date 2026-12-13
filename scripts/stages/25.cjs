// Stage 25 (post-release): save kits and drum patterns of your own. “Save kit as…” puts every drum (sound, level,
// effects) into My kits in the kit menu; it loads in another project, Save / Rename / Delete work; “Save pattern as…”
// keeps a clip's steps (soft hits) and swing, and loads into another clip or a new one — rows matched by drum type,
// so it also works with a different kit. Kept on this device (survive a reload).
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[25] = async (browser) => {
  const { page, errors } = await open(browser);
  let answer = '';
  page.on('dialog', (d) => d.type() === 'prompt' ? d.accept(answer) : d.accept());
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const drumsT = () => H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'drums'))));
  const show = (clipId) => H(page, (clipId) => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: clipId ? [clipId] : [], editorTab: 'clip' }); }, clipId);
  await show();
  await page.selectOption('[data-testid=kit-select]', 'Acoustic');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Acoustic');

  // ---- kits
  await H(page, () => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[1]; p.gain = 1.25; p.fx = [{ type: 'echo', preset: 'Slap', params: { time: 0, feedback: 0.15, tone: 0.8, mix: 0.35 }, on: true }]; }));
  answer = 'Big Room';
  await page.click('[data-testid=kit-save-as]');
  await page.waitForFunction(() => !!window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.libraryId);
  let t = await drumsT();
  const opt = await page.$$eval('[data-testid=kit-select] optgroup[label="My kits"] option', (o) => o.map((x) => x.textContent));
  const sel = await page.$eval('[data-testid=kit-select]', (s) => s.value);
  ok('Save kit as… adds it to the kit menu under My kits; the track is on it, not edited',
    t.drums.kit.name === 'Big Room' && opt.includes('Big Room') && sel === `my:${t.drums.kit.libraryId}` && !(await page.isVisible('[data-testid=kit-reset]')) && (await page.isDisabled('[data-testid=kit-save]')),
    JSON.stringify({ kit: t.drums.kit.name, opt, sel }));
  const kitId = t.drums.kit.libraryId;

  // edit, Save over it, then another kit and back
  await H(page, () => window.__432.commit((d) => { d.tracks.find((x) => x.kind === 'drums').drums.pads[0].tuneCents = 30; }));
  const editedNow = await page.isEnabled('[data-testid=kit-save]');
  await page.click('[data-testid=kit-save]');
  await page.waitForFunction(() => document.querySelector('[data-testid=kit-save]')?.disabled);
  await page.selectOption('[data-testid=kit-select]', 'Electronic');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Electronic');
  await page.selectOption('[data-testid=kit-select]', `my:${kitId}`);
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Big Room');
  t = await drumsT();
  ok('Save puts your changes into the kit; choosing it from My kits brings every drum back (level, tuning, effect)',
    editedNow && t.drums.pads[1].gain === 1.25 && t.drums.pads[0].tuneCents === 30 && t.drums.pads[1].fx?.[0]?.type === 'echo' && t.drums.pads[1].voice === 'asnare',
    JSON.stringify({ editedNow, gain: t.drums.pads[1].gain, cents: t.drums.pads[0].tuneCents, fx: t.drums.pads[1].fx?.map((f) => f.type) }));

  // ---- patterns
  await page.click('[data-testid=drums-add-clip]');
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'drums'));
  const clipId = await H(page, () => window.__432.getProject().clips.find((c) => c.type === 'drums').id);
  await H(page, (id) => window.__432.commit((d) => { const c = d.clips.find((x) => x.id === id); c.steps[0][0] = 1; c.steps[0][8] = 1; c.steps[1][4] = 1; c.steps[1][12] = 0.5; c.swing = 0.3; }), clipId);
  answer = 'Boom Bap';
  await page.click('[data-testid=pattern-save-as]');
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=pattern-load] option')].some((o) => o.textContent.replace(/^✓ /, '') === 'Boom Bap'));
  // the clip now matches what was saved, so the menu shows it as the one it's on
  ok('Saved pattern shows in the menu, ticked as the one this clip is on', await page.$eval('[data-testid=pattern-load]', (s) => s.options[s.selectedIndex].textContent === '✓ Boom Bap'));

  // another project, a different kit: the pattern and the kit are there
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks.some((x) => x.kind === 'drums'));
  await show();
  await page.selectOption('[data-testid=kit-select]', 'Lo-fi Tape');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Lo-fi Tape');
  const pid = await page.$eval('[data-testid=pattern-load]', (s) => [...s.options].find((o) => o.textContent.replace(/^✓ /, '') === 'Boom Bap')?.value);
  await page.selectOption('[data-testid=pattern-load]', pid);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'drums'));
  const res = await H(page, () => {
    const p = window.__432.getProject(), t = p.tracks.find((x) => x.kind === 'drums'), c = p.clips.find((x) => x.type === 'drums');
    const row = (re) => c.steps[t.drums.pads.findIndex((x) => re.test(x.name))];
    return { kick: row(/kick/i)?.join(''), snare: row(/snare/i)?.join(''), swing: c.swing, name: c.name, kitOpts: [...document.querySelectorAll('[data-testid=kit-select] option')].map((o) => o.textContent) };
  });
  ok('After a reload, in a new project with another kit: the pattern loads into a new clip (kick and snare rows matched, soft hit and swing kept); My kits is still there',
    res.kick === '1000000010000000' && res.snare === '0000100000000.5000' && res.swing === 0.3 && res.kitOpts.includes('Big Room'),
    JSON.stringify(res));

  // rename + delete
  answer = 'Boom Bap 2';
  await page.click('[data-testid=pattern-manage]');
  await page.click('[data-testid="pattern-item-Boom Bap"] button:has-text("Rename")');
  await page.waitForSelector('[data-testid="pattern-item-Boom Bap 2"]');
  await page.click('[data-testid="pattern-delete-Boom Bap 2"]');
  await page.waitForFunction(() => ![...document.querySelectorAll('[data-testid=pattern-genre] option')].some((o) => o.value === 'My patterns')); // built-in genres stay
  await page.selectOption('[data-testid=kit-select]', `my:${kitId}`);
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Big Room');
  await page.click('[data-testid=kit-delete]');
  await page.waitForFunction(() => !window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.libraryId);
  t = await drumsT();
  const gone = await page.$$eval('[data-testid=kit-select] optgroup', (g) => g.length);
  ok('Patterns can be renamed and deleted; deleting your kit removes it from the menu while the track keeps its drums',
    gone === 0 && t.drums.pads[1].gain === 1.25, JSON.stringify({ optgroups: gone, gain: t.drums.pads[1].gain }));
  ok('No page errors during Stage 25', errors.length === 0, errors.slice(0, 3).join(' | '));
};
