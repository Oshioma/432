// Stage 32 (post-release; BUILD_PROGRESS Stage 35): box select, like a marquee in an image editor.
// Timeline: drag on empty lane space to select every clip the box touches (Shift adds); a click still seeks.
// (The drum grid stays click-to-toggle — box select there was taken back out on request.)
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[32] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.click('[data-testid=add-synth]');
  await page.waitForFunction(() => window.__432.getProject().tracks.length >= 2);
  // clips: drums at bars 1, 3 and 9; synth at bar 2 and 9
  await H(page, () => {
    const { commit, getProject } = window.__432; const p = getProject();
    const d = p.tracks.find((t) => t.kind === 'drums'), s = p.tracks.find((t) => t.kind !== 'drums');
    const drum = (start) => ({ id: `clp_t${start}`, type: 'drums', trackId: d.id, name: `Beat ${start}`, start, length: 4, steps: d.drums.pads.map(() => new Array(16).fill(0)), patternOffset: 0 });
    const midi = (start) => ({ id: `clp_m${start}`, type: 'midi', trackId: s.id, name: `Notes ${start}`, start, length: 4, notes: [] });
    commit((x) => { x.clips.push(drum(0), drum(8), drum(32), midi(4), midi(32)); });
    window.__432.ui.set({ selectedClipIds: [], pxPerBeat: 20 });
  });
  await page.waitForFunction(() => window.__432.getProject().clips.length === 5);
  const clipsAt = () => H(page, () => { const p = window.__432.getProject(); return Object.fromEntries(p.clips.map((c) => [c.id, `${p.tracks.findIndex((t) => t.id === c.trackId)}@${c.start}`])); });
  const where = await clipsAt();
  const lanes = await page.$$eval('.lane', (ls) => ls.slice(0, 2).map((l) => { const r = l.getBoundingClientRect(); return { x: r.left, y: r.top, h: r.height }; }));
  const ppb = 20;
  // box from beat 1 on the drums lane to beat 26 on the synth lane: drums@0, drums@8, synth@4 — not the two at beat 32
  const x0 = lanes[0].x + 1 * ppb, y0 = lanes[0].y + 8, x1 = lanes[0].x + 26 * ppb, y1 = lanes[1].y + lanes[1].h - 8;
  // start on empty space (beat 26 of the synth lane) and drag up-left, as you would round a group
  await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
  const boxShown = await page.isVisible('[data-testid=clip-marquee]');
  await page.mouse.move(x0, y0, { steps: 4 }); await page.mouse.up();
  const ids = await H(page, () => window.__432.ui.get().selectedClipIds);
  const picked = ids.map((i) => where[i]).sort();
  ok('Timeline: dragging a box over empty lane space selects every clip it touches, across tracks (a dashed box shows while dragging)',
    boxShown && JSON.stringify(picked) === JSON.stringify(['0@0', '0@8', '1@4']) && !(await page.isVisible('[data-testid=clip-marquee]')), JSON.stringify({ boxShown, picked }));
  const same = JSON.stringify(await clipsAt()) === JSON.stringify(where);

  // Shift-drag adds the two at beat 32; then a plain click on empty space deselects and seeks
  const bx = lanes[0].x + 30 * ppb, bx1 = lanes[0].x + 36 * ppb;
  await page.keyboard.down('Shift'); await page.mouse.move(bx, y0); await page.mouse.down(); await page.mouse.move(bx1, y1, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Shift');
  const n5 = (await H(page, () => window.__432.ui.get().selectedClipIds)).length;
  await page.mouse.click(lanes[0].x + 20 * ppb, y0);
  const after = await H(page, () => ({ n: window.__432.ui.get().selectedClipIds.length, ph: window.__432.ui.get().playhead }));
  ok('Shift + drag adds to the selection; a plain click on empty space still clears it and moves the playhead; nothing moved',
    n5 === 5 && after.n === 0 && Math.abs(after.ph - 20) < 1.01 && same, JSON.stringify({ n5, after, same }));

  ok('No page errors during Stage 32', errors.length === 0, errors.slice(0, 3).join(' | '));
};
