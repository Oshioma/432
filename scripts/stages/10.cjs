// Stage 10 (post-release): File menu "Save As…" copies the project (with its audio) under a new name and switches to the copy.
const { stages, open, ok, wavBuf, sine } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[10] = async (browser) => {
  const { page, errors } = await open(browser);
  let answer = null;
  page.on('dialog', (d) => (d.type() === 'prompt' ? (answer === null ? d.dismiss() : d.accept(answer)) : d.accept()));
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const wav = Array.from(wavBuf(sine(220, 2)));
  await H(page, async (bytes) => {
    const H = window.__432; const P = H.getProject();
    H.commit((d) => { d.name = 'My Song'; d.bpm = 97; });
    H.ui.set({ selectedTrackId: P.tracks.find((t) => t.kind === 'audio').id, playhead: 0 });
    await H.C.importFiles([new File([new Uint8Array(bytes)], 'vox.wav', { type: 'audio/wav' })], { beat: 0 });
    await H.saveNow();
  }, wav);
  const orig = await H(page, () => { const p = window.__432.getProject(); return { id: p.id, clips: p.clips.length, asset: p.clips[0]?.assetId }; });

  // Cancel the prompt → nothing happens
  await page.click('[data-testid=project-menu]');
  const label = await page.locator('[data-testid=save-as]').textContent();
  ok('Project menu has “Save As…”', label.startsWith('Save As…'), label);
  await page.click('[data-testid=save-as]');
  await page.waitForTimeout(300);
  ok('Cancelling the name prompt changes nothing', await H(page, (id) => window.__432.getProject().id === id, orig.id));

  // Save As "My Song v2"
  answer = 'My Song v2';
  await page.click('[data-testid=project-menu]'); await page.click('[data-testid=save-as]');
  await page.waitForFunction((id) => window.__432.getProject().id !== id, orig.id);
  const now = await H(page, () => { const p = window.__432.getProject(); return { id: p.id, name: p.name, bpm: p.bpm, clips: p.clips.length, asset: p.clips[0]?.assetId }; });
  ok('Save As switches to a new project with the new name and the same content',
    now.name === 'My Song v2' && now.bpm === 97 && now.clips === orig.clips && now.asset === orig.asset, JSON.stringify(now));
  ok('Top bar shows the new name', (await page.locator('[data-testid=project-menu]').textContent()).includes('My Song v2'));
  ok('Toast confirms the original is unchanged', await page.locator('text=“My Song” is unchanged').isVisible());

  // Edit the copy; original stays as it was
  await H(page, async () => { window.__432.commit((d) => { d.bpm = 140; d.clips = []; }); await window.__432.saveNow(); });
  const stored = await H(page, async (id) => { const o = await window.__432.idb.getProject(id); return { name: o.name, bpm: o.bpm, clips: o.clips.length }; }, orig.id);
  ok('Editing the copy leaves the original untouched', stored.name === 'My Song' && stored.bpm === 97 && stored.clips === 1, JSON.stringify(stored));
  const audioOk = await H(page, async (a) => !!(await window.__432.getDecoded(a)), orig.asset);
  ok('The copy\'s audio is available (shared recording, no re-upload needed)', audioOk);

  // Ctrl+Shift+S
  answer = 'Shortcut Copy';
  await page.keyboard.press('Control+Shift+s');
  await page.waitForFunction(() => window.__432.getProject().name === 'Shortcut Copy');
  ok('Ctrl+Shift+S opens Save As', true);
  const both = await H(page, async () => (await window.__432.idb.listProjects()).map((p) => p.name));
  ok('All three projects are in the project list', ['My Song', 'My Song v2', 'Shortcut Copy'].every((n) => both.includes(n)), both.join(', '));
  // saving never interrupts playback
  answer = 'Playing Copy';
  const st = () => H(page, () => { const u = window.__432.ui.get(); return { playing: u.playing, beat: u.playhead, tab: u.editorTab, sel: u.selectedTrackId }; });
  await page.click('[data-testid=play]'); await page.waitForTimeout(700);
  const before = await st();
  await page.click('[data-testid=project-menu]'); await page.click('[data-testid=save-now]'); await page.waitForTimeout(400);
  await page.click('[data-testid=project-menu]'); await page.click('[data-testid=save-as]');
  await page.waitForFunction(() => window.__432.getProject().name === 'Playing Copy'); await page.waitForTimeout(400);
  const after = await st();
  ok('Save and Save As run in the background: the music keeps playing, playhead keeps moving, nothing resets',
    after.playing && after.beat > before.beat + 0.5 && after.tab === before.tab && after.sel === before.sel, JSON.stringify({ before, after }));
  await page.click('[data-testid=stop]');
  ok('No page errors during Stage 10', errors.length === 0, errors.slice(0, 3).join(' | '));
};
