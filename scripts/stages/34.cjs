// Stage 34 (post-release; BUILD_PROGRESS Stage 36): reorder tracks by dragging — a header (anywhere but its controls)
// or its ⋮⋮ grip; a line shows where it lands; clips and settings go with the track; Undo puts it back.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[34] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.click('[data-testid=add-synth]'); await page.click('[data-testid=add-bells]');
  await page.waitForFunction(() => window.__432.getProject().tracks.length >= 3);
  await H(page, () => { const { commit, getProject } = window.__432; const b = getProject().tracks.at(-1);
    commit((d) => { d.clips.push({ id: 'clp_bell', type: 'midi', trackId: b.id, name: 'Chimes', start: 0, length: 4, notes: [{ id: 'n1', pitch: 72, start: 0, length: 1, velocity: 100 }] }); d.tracks.at(-1).volume = 0.6; }); });
  const order = () => H(page, () => window.__432.getProject().tracks.map((t) => t.id).join(','));
  const ids = await H(page, () => window.__432.getProject().tracks.map((t) => t.id));
  const want = (...k) => k.map((i) => ids[i]).join(',');
  const N = ids.length, B = N - 1; // the Bells track was added last
  const names = await H(page, () => window.__432.getProject().tracks.map((t) => t.name));
  const o0 = await order();
  const head = (n) => page.locator(`[data-testid="track-${n}"]`);
  const bellName = names.at(-1), drumName = names[0];
  // drag the Bells header (by its type label) above the first track
  const bb = await head(bellName).locator('.kind').boundingBox(), top = await head(drumName).boundingBox();
  await page.mouse.move(bb.x + 10, bb.y + bb.height / 2); await page.mouse.down();
  await page.mouse.move(bb.x + 10, top.y + 10, { steps: 8 });
  const line = await page.isVisible('[data-testid=track-drop]');
  await page.mouse.up();
  const o1 = await order();
  const kept = await H(page, () => { const p = window.__432.getProject(), t = p.tracks[0]; return { clip: p.clips.find((c) => c.id === 'clp_bell').trackId === t.id, vol: t.volume }; });
  const firstHead = await page.$eval('.trackhead', (h) => h.dataset.testid);
  ok('Dragging the Bells header to the top moves the track there (a line shows where it lands); its clip and volume go with it',
    o0 === ids.join(',') && o1 === want(B, ...ids.slice(0, B).map((_, i) => i)) && line && kept.clip && kept.vol === 0.6 && firstHead === `track-${bellName}`, JSON.stringify({ o0, o1, line, kept, firstHead }));

  // the ⋮⋮ grip: drums to the bottom
  const g = await page.locator(`[data-testid="track-grip-${drumName}"]`).boundingBox();
  const last = await head(names[1]).boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
  await page.mouse.move(g.x + 3, last.y + last.height - 5, { steps: 8 }); await page.mouse.up();
  const o2 = await order();
  // the volume slider and buttons do not start a move
  const vol = await head(bellName).locator('input[type=range]').first().boundingBox();
  await page.mouse.move(vol.x + 4, vol.y + vol.height / 2); await page.mouse.down(); await page.mouse.move(vol.x + 4 + 30, vol.y + 300, { steps: 6 }); await page.mouse.up();
  const o3 = await order();
  // a plain click selects the track without moving it
  await head(names[1]).locator('.kind').click();
  const o4 = await order(); const selT = await H(page, () => window.__432.ui.get().selectedTrackId === window.__432.getProject().tracks.find((t) => t.kind !== 'drums' && !/bell/i.test(t.name)).id);
  ok('The ⋮⋮ grip moves a track too (drums down one place); dragging a slider or clicking a header does not move anything',
    o2 === want(B, 1, 0, ...ids.slice(2, B).map((_, i) => i + 2)) && o3 === o2 && o4 === o2 && selT, JSON.stringify({ o2, o3, o4, selT }));

  // Undo: the slider drag (volume), then the grip move, then the Bells move
  for (let i = 0; i < 2; i++) await page.keyboard.press('Control+KeyZ');
  const o5 = await order();
  await page.keyboard.press('Control+KeyZ');
  const o6 = await order();
  ok('Undo puts the tracks back, one move at a time', o5 === o1 && o6 === o0, JSON.stringify({ o5: o5 === o1, o6: o6 === o0 }));
  ok('No page errors during Stage 34', errors.length === 0, errors.slice(0, 3).join(' | '));
};
