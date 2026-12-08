// Stage 24 (post-release): Bass / Keys / Pad sounds keep your edits while you're on the project, like drum kits:
// picking another sound stores the one you leave; picking it again brings your settings back (also after a reload);
// the pads show “edited”; Reset sound goes back to the sound as it comes and Undo undoes that.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[24] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const show = () => H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'synth'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument' }); });
  const bass = () => H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'synth'))));
  const keepSound = async (name) => { await page.dblclick(`[data-testid="sound-${name}"]`); await page.waitForFunction((n) => window.__432.getProject().tracks.find((x) => x.kind === 'synth').synth.preset === n, name); };
  await show();
  await page.selectOption('[data-testid=synth-family]', 'synthbass'); // browse Bass sounds on the Keys track
  await page.click('[data-testid="synthbasscat-Analog Bass"]');
  await keepSound('Solid Bass');
  const t0 = await bass();
  const clean = !(await page.isVisible('[data-testid=sound-reset]')) && !(await page.isVisible('[data-testid="edited-Solid Bass"]'));

  await H(page, () => window.__432.commit((d) => { const s = d.tracks.find((x) => x.kind === 'synth').synth; s.cutoff = 1234; s.wave2 = 'square'; }));
  const marked = (await page.isVisible('[data-testid=sound-reset]')) && (await page.isVisible('[data-testid="edited-Solid Bass"]'));
  const named = (await bass()).synth.preset === 'Solid Bass';
  ok('Turning knobs (even Osc 2) keeps the sound’s name and marks it “edited”, with Reset sound', clean && marked && named, JSON.stringify({ clean, marked, named }));

  await keepSound('Warm Saw');
  let t = await bass();
  const other = t.synth.cutoff !== 1234 && t.synthEdits?.['synthbass:Solid Bass']?.cutoff === 1234 && (await page.isVisible('[data-testid="edited-Solid Bass"]')) && !(await page.isVisible('[data-testid=sound-reset]'));
  ok('Picking another sound keeps the edited one on the track (still marked “edited”)', other, JSON.stringify({ cutoff: t.synth.cutoff, kept: Object.keys(t.synthEdits ?? {}) }));

  await H(page, () => window.__432.saveNow());
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks.some((x) => x.kind === 'synth'));
  await show();
  await page.click('[data-testid="synthbasscat-Analog Bass"]');
  await keepSound('Solid Bass');
  t = await bass();
  ok('After a reload, picking it again brings your settings back', t.synth.cutoff === 1234 && t.synth.wave2 === 'square' && !t.synthEdits, JSON.stringify({ cutoff: t.synth.cutoff, wave2: t.synth.wave2, kept: Object.keys(t.synthEdits ?? {}) }));

  await page.click('[data-testid=sound-reset]');
  t = await bass();
  const reset = t.synth.cutoff === t0.synth.cutoff && t.synth.wave2 === t0.synth.wave2 && !(await page.isVisible('[data-testid=sound-reset]'));
  await page.keyboard.press('Control+z');
  t = await bass();
  ok('Reset sound puts it back as it comes; Undo brings the edits back', reset && t.synth.cutoff === 1234, JSON.stringify({ reset, undo: t.synth.cutoff }));
  // Save sound as…: into Custom, the track is then on it; Save puts changes in; Rename
  let answer = 'My Fat Solid';
  page.on('dialog', (d) => d.type() === 'prompt' ? d.accept(answer) : d.accept());
  await page.click('[data-testid=sound-save-as]');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'synth').synth.preset.startsWith('custom:'));
  t = await bass();
  const onMine = t.synth.cutoff === 1234 && !(await page.isVisible('[data-testid=sound-reset]')) && (await page.isDisabled('[data-testid=sound-save]'));
  await page.click('[data-testid="synthbasscat-Custom"]');
  const inCustom = await page.isVisible('[data-testid="sound-My Fat Solid"]');
  ok('Save sound as… puts the sound (with its edits) into Custom and the track is on it, not edited', onMine && inCustom, JSON.stringify({ preset: t.synth.preset, onMine, inCustom }));
  await H(page, () => window.__432.commit((d) => { d.tracks.find((x) => x.kind === 'synth').synth.cutoff = 2222; }));
  const canSave = await page.isEnabled('[data-testid=sound-save]');
  await page.click('[data-testid=sound-save]');
  await page.waitForFunction(() => document.querySelector('[data-testid=sound-save]')?.disabled);
  answer = 'Big Solid';
  await page.click('[data-testid=sound-rename]');
  await page.waitForSelector('[data-testid="sound-Big Solid"]');
  await page.click('[data-testid="synthbasscat-Analog Bass"]');
  await keepSound('Warm Saw');
  const id = t.synth.preset;
  await page.click('[data-testid="synthbasscat-Custom"]');
  await page.dblclick('[data-testid="sound-Big Solid"]');
  await page.waitForFunction((k) => window.__432.getProject().tracks.find((x) => x.kind === 'synth').synth.preset === k, id);
  t = await bass();
  ok('Save puts later changes into your sound; Rename renames it; picking it again brings the saved settings', canSave && t.synth.cutoff === 2222 && t.synth.wave2 === 'square', JSON.stringify({ canSave, cutoff: t.synth.cutoff }));
  // Custom has no limit: 10 more saves, all kept, one “Save here” after them
  for (let k = 0; k < 10; k++) {
    answer = `Extra ${k}`;
    await page.click('[data-testid=sound-save-as]');
    await page.waitForFunction((n) => window.__432cloud.customSounds.get().synthbass.some((x) => x.sound?.name === n), answer);
  }
  await page.click('[data-testid="synthbasscat-Custom"]');
  const pads = await page.$$eval('[data-testid=synth-sounds] .soundpad:not(.empty)', (b) => b.length);
  const empties = await page.$$eval('[data-testid=synth-sounds] .soundpad.empty', (b) => b.length);
  ok('Custom has no limit: 11 saved Bass sounds all show, with one “Save here” after them', pads === 11 && empties === 1, `${pads} sounds · ${empties} Save here`);
  ok('No page errors during Stage 24', errors.length === 0, errors.slice(0, 3).join(' | '));
};
