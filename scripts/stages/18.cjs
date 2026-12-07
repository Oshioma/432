// Stage 18 (post-release): step-sequencer row Mute / Solo — every row has M and S buttons; a muted row is silent in
// playback and export, soloed rows play alone, the choice is saved with the project and undoes with Ctrl/Cmd+Z.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[18] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.waitForFunction(() => window.__432?.getProject()?.clips.some((c) => c.type === 'drums'));
  await H(page, () => { const H = window.__432; const c = H.getProject().clips.find((x) => x.type === 'drums'); H.ui.set({ selectedClipIds: [c.id], selectedTrackId: c.trackId, editorTab: 'clip' }); });
  await page.waitForSelector('[data-testid=pad-mute-0]');
  const n = await H(page, () => window.__432.getProject().tracks.find((t) => t.kind === 'drums').drums.pads.length);
  const counts = await H(page, () => [document.querySelectorAll('[data-testid^=pad-mute-]').length, document.querySelectorAll('[data-testid^=pad-solo-]').length]);
  ok(`Every step-sequencer row has a Mute and a Solo button (${n} rows)`, counts[0] === n && counts[1] === n, counts.join(' / '));

  // one bar: row i hits on its own 16th; measure each slot in an export render
  const render = () => H(page, async () => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'drums');
    const steps = t.drums.pads.map((_, i) => Array.from({ length: 16 }, (_, s) => (i < 8 && s === i * 2 ? 1 : 0)));
    P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.solo = false; }); P.loop.enabled = false;
    const b = await H.renderProject(P, { from: 0, to: 4, tail: 0, limiter: false });
    const d = b.getChannelData(0), sr = b.sampleRate, st = (60 / P.bpm / 4) * sr;
    return Array.from({ length: 8 }, (_, i) => { let m = 0; for (let k = Math.round(i * 2 * st); k < Math.round((i * 2 + 1.6) * st); k++) m = Math.max(m, Math.abs(d[k] ?? 0)); return m; });
  });
  const loud = (p) => p.map((x) => (x > 0.01 ? 1 : 0)).join('');
  const all = await render();
  await page.click('[data-testid=pad-mute-1]');
  const muted = await render();
  const rowOff = await page.$eval('[data-testid=row-1]', (r) => r.classList.contains('rowoff'));
  ok('Muting the Snare row silences it in the export, the other rows still play, the row is dimmed', loud(all) === '11111111' && loud(muted) === '10111111' && rowOff, `${loud(all)} → ${loud(muted)}`);
  await page.click('[data-testid=pad-solo-0]');
  await page.click('[data-testid=pad-solo-3]');
  const solo = await render();
  ok('Soloing Kick and Closed Hat plays only those two rows', loud(solo) === '10010000', loud(solo));
  const saved = await H(page, () => window.__432.getProject().tracks.find((t) => t.kind === 'drums').drums.pads.slice(0, 4).map((p) => `${p.mute ? 'M' : '-'}${p.solo ? 'S' : '-'}`).join(' '));
  ok('Mute and solo are stored on the pads (saved with the project)', saved === '-S M- -- -S', saved);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  const back = await render();
  ok('Undo (×3) brings every row back', loud(back) === '11111111', loud(back));
  ok('No page errors during Stage 18', errors.length === 0, errors.slice(0, 3).join(' | '));
};
