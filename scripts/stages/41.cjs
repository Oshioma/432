// Stage 41 (BUILD_PROGRESS Stage 55): “Save as template” (a whole song kept under Start from, audio included) and
// favourite sounds (★ on any instrument or drum sound, a ★ Favourites tab, kept after a reload).
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const answer = (page, text) => page.once('dialog', (d) => (d.type() === 'prompt' ? d.accept(text) : d.accept()));

stages[41] = async (browser) => {
  const { page, errors } = await open(browser);

  // ---- Save as template: the demo song with its audio
  const src = await H(page, () => { const p = window.__432.getProject(); return { id: p.id, tracks: p.tracks.length, clips: p.clips.length, audio: p.clips.filter((c) => c.type === 'audio').length, bpm: p.bpm }; });
  await page.click('[data-testid=project-menu]');
  answer(page, 'My Groove');
  await page.click('[data-testid=save-template]');
  await page.waitForFunction(() => window.__432.library?.get().items.some((x) => x.kind === 'template' && x.name === 'My Groove' && x.data), null, { timeout: 5000 }).catch(() => {});
  const saved = await H(page, async () => {
    const { library } = window.__432; const it = library.get().items.find((x) => x.kind === 'template' && x.name === 'My Groove');
    return it ? { tracks: it.data.project.tracks.length, clips: it.data.project.clips.length } : null;
  });
  ok('Save as template keeps the whole song (tracks, clips, audio)', saved && saved.tracks === src.tracks && saved.clips === src.clips, JSON.stringify({ src, saved }));

  // change the song: the template must not follow
  await H(page, () => window.__432.commit((d) => { d.tracks.pop(); d.bpm = 140; }));
  await page.click('[data-testid=project-menu]');
  const listed = await page.isVisible('[data-testid="mytemplate-My Groove"]');
  ok('The template is listed under Start from', listed);
  await page.click('[data-testid="mytemplate-My Groove"]');
  await page.waitForFunction((id) => window.__432.getProject().id !== id && window.__432.getProject().name === 'My Groove', src.id, { timeout: 10000 });
  const fresh = await H(page, () => { const p = window.__432.getProject(); return { id: p.id, tracks: p.tracks.length, clips: p.clips.length, bpm: p.bpm }; });
  ok('A new song from the template is an exact copy with its own identity', fresh.tracks === src.tracks && fresh.clips === src.clips && fresh.bpm === src.bpm && fresh.id !== src.id, JSON.stringify(fresh));
  const lvl = await H(page, async () => {
    const W = window.__432; const buf = await W.renderProject(W.getProject(), { from: 0, to: 8, tail: 0 });
    const d = buf.getChannelData(0); let e = 0; for (const v of d) e += v * v; return Math.sqrt(e / d.length);
  });
  ok('The song from the template plays (its audio and sounds are all there)', lvl > 0.01, `rms ${lvl.toFixed(3)}`);

  // reload: templates are kept on the device
  await page.reload();
  await page.waitForSelector('[data-testid=badge432]', { state: 'attached' });
  await page.click('[data-testid=project-menu]');
  ok('Templates are kept after a reload', await page.isVisible('[data-testid="mytemplate-My Groove"]'));
  await page.hover('[data-testid="mytemplate-My Groove"]');
  answer(page, 'Groove Start');
  await page.click('[data-testid="mytemplate-rename-My Groove"]');
  await page.waitForSelector('[data-testid="mytemplate-Groove Start"]');
  ok('A template can be renamed', true);
  // same name again asks to replace, and replaces rather than duplicating (the menu is still open after Rename)
  const prompts = [];
  const h = (d) => { prompts.push(d.type()); d.type() === 'prompt' ? d.accept('Groove Start') : d.accept(); };
  page.on('dialog', h);
  await page.click('[data-testid=save-template]');
  await page.waitForTimeout(400);
  page.off('dialog', h);
  const count = await H(page, () => window.__432.library.get().items.filter((x) => x.kind === 'template' && x.data).length);
  ok('Saving under an existing name asks, then replaces it', prompts.includes('confirm') && count === 1, `${prompts.join(',')} · ${count} template(s)`);
  await page.click('[data-testid=project-menu]');
  await page.hover('[data-testid="mytemplate-Groove Start"]');
  answer(page);
  await page.click('[data-testid="mytemplate-delete-Groove Start"]');
  await page.waitForSelector('[data-testid="mytemplate-Groove Start"]', { state: 'detached' });
  ok('A template can be deleted', true);
  await page.keyboard.press('Escape');

  // ---- favourite sounds: an instrument
  await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'synth'); window.__432.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument', editorCollapsed: false }); });
  await page.waitForSelector('[data-testid=synth-sounds]');
  const first = page.locator('[data-testid=synth-sounds] .soundpad:not(.empty)').first();
  const name = (await first.locator('.sname').textContent()).trim();
  await first.hover();
  await page.click(`[data-testid="fav-${name}"]`);
  const chip = page.locator('[data-testid=synth-sounds] .soundcats .chip', { hasText: '★ Favourites' });
  await chip.waitFor();
  ok('Starring a sound adds a ★ Favourites tab', (await chip.textContent()).includes('1'), (await chip.textContent()).trim());
  await chip.click();
  const shown = await page.$$eval('[data-testid=synth-sounds] .soundpad .sname', (x) => x.map((e) => e.textContent.trim()));
  ok('The Favourites tab shows the starred sound', shown.length === 1 && shown[0] === name, shown.join(', '));
  await page.dblclick(`[data-testid="sound-${name}"]`);
  ok('A favourite can be picked from the tab', await page.isVisible(`[data-testid="sound-${name}"].kept`));

  // ---- a drum sound
  await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); window.__432.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'clip', drumPad: 0, editorCollapsed: false }); });
  await page.waitForSelector('[data-testid=pad-sounds]');
  const dfirst = page.locator('[data-testid=pad-sounds] .soundpad:not(.empty)').nth(1);
  const dname = (await dfirst.locator('.sname').textContent()).trim();
  await dfirst.hover();
  await page.click(`[data-testid="fav-${dname}"]`);
  const dchip = page.locator('[data-testid=pad-sounds] .soundcats .chip', { hasText: '★ Favourites' });
  await dchip.waitFor();
  ok('Drum sounds can be starred too', true, dname);

  // ---- kept after a reload, and unstarring removes it
  await page.reload();
  await page.waitForSelector('[data-testid=badge432]', { state: 'attached' });
  await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'synth'); window.__432.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument', editorCollapsed: false }); });
  await page.waitForSelector('[data-testid=synth-sounds]');
  const chip2 = page.locator('[data-testid=synth-sounds] .soundcats .chip', { hasText: '★ Favourites' });
  ok('Favourites are kept after a reload', (await chip2.count()) === 1);
  await chip2.click();
  await page.hover(`[data-testid="sound-${name}"]`);
  await page.click(`[data-testid="fav-${name}"]`);
  await page.waitForTimeout(200);
  ok('Unstarring the last favourite removes the tab', (await chip2.count()) === 0);
  const tomb = await H(page, () => window.__432.library.get().items.filter((x) => x.kind === 'favourite').map((x) => !!x.data));
  ok('Unstarring keeps a tombstone so other devices un-star it too', tomb.includes(false) && tomb.includes(true), JSON.stringify(tomb));

  ok('Stage 41: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
};
