// Stage 32 (post-release; BUILD_PROGRESS Stage 35): box select, like a marquee in an image editor.
// Timeline: drag on empty lane space to select every clip the box touches (Shift adds); a click still seeks.
// Drum grid: drag across steps to select hits; arrows nudge, drag a selected hit to move the group (Alt copies),
// level buttons, Delete, Ctrl/Cmd+C / V into another clip — none of it touches the clips or the playhead.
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

  // ---- drum grid
  const clip0 = Object.keys(where).find((i) => where[i] === '0@0'), clip1 = Object.keys(where).find((i) => where[i] === '0@8');
  await H(page, (id) => {
    window.__432.commit((d) => { const c = d.clips.find((x) => x.id === id); c.steps = c.steps.map(() => new Array(16).fill(0)); c.steps[0][0] = 1; c.steps[0][4] = 1; c.steps[1][4] = 0.5; c.steps[3][2] = 1; c.steps[3][10] = 1; });
    const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); window.__432.ui.set({ selectedTrackId: t.id, selectedClipIds: [id], editorTab: 'clip' });
  }, clip0);
  await page.waitForSelector('[data-testid=step-grid]');
  const steps = (id = clip0) => H(page, (id) => window.__432.getProject().clips.find((c) => c.id === id).steps.map((r) => r.map((v) => (v ? (v === 1 ? 'X' : v === 0.5 ? 'x' : 'g') : '.')).join('')), id);
  const centre = async (i, s) => { const b = await page.locator(`[data-testid=step-${i}-${s}]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  // box from step 0-0 to 3-6: hits 0:0, 0:4, 1:4, 3:2 (not 3:10)
  let [ax, ay] = await centre(0, 0), [bx2, by2] = await centre(3, 6);
  await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(bx2, by2, { steps: 6 });
  const sBox = await page.isVisible('[data-testid=step-marquee]');
  await page.mouse.up();
  const count = await page.textContent('[data-testid=step-sel-count]');
  const before = await steps();
  ok('Drum grid: dragging a box across the steps selects the hits inside (outlined), with a bar showing how many — the steps themselves unchanged',
    sBox && count === '4 hits selected' && (await page.$$('.cell.picked')).length >= 4 && before[0] === 'X...X...........' && before[3] === '..X.......X.....', JSON.stringify({ sBox, count, before }));

  // arrow right twice, down once — the playhead and clips stay put
  const ph0 = await H(page, () => window.__432.ui.get().playhead);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  const s1 = await steps();
  const ph1 = await H(page, () => window.__432.ui.get().playhead);
  ok('Arrow keys nudge the selected hits (right 2, down 1); the hit outside the box stays; the playhead does not move',
    s1[0] === '................' && s1[1] === '..X...X.........' && s1[2] === '......x.........' && s1[3] === '..........X.....' && s1[4] === '....X...........' && ph0 === ph1, JSON.stringify({ s1, ph0, ph1 }));

  // level buttons, then drag a selected hit two steps left (move), then Alt-drag copies
  await page.click('[data-testid=step-sel-soft]');
  const s2 = await steps();
  [ax, ay] = await centre(1, 2); [bx2, by2] = await centre(1, 0);
  await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(bx2, by2, { steps: 6 }); await page.mouse.up();
  const s3 = await steps();
  [ax, ay] = await centre(1, 0); [bx2, by2] = await centre(1, 8);
  await page.keyboard.down('Alt'); await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(bx2, by2, { steps: 6 }); await page.mouse.up(); await page.keyboard.up('Alt');
  const s4 = await steps();
  ok('Level buttons set the selected hits (Soft); dragging a selected hit moves the whole group; Alt-drag copies it',
    s2[1] === '..g...g.........' && s3[1] === 'g...g...........' && s3[4] === '..g.............' && s4[1] === 'g...g...g...g...' && s4[4] === '..g.......g.....' && s4[3] === '..........X.....',
    JSON.stringify({ s2: s2.slice(0, 5), s3: s3.slice(0, 5), s4: s4.slice(0, 5) }));

  // copy, paste into another clip; Delete clears only the hits; Esc lets go
  await page.keyboard.press('Control+KeyC');
  await H(page, (id) => window.__432.ui.set({ selectedClipIds: [id] }), clip1);
  await page.waitForFunction(() => !document.querySelector('[data-testid=step-selection]'));
  await page.keyboard.press('Control+KeyV');
  const p1 = await steps(clip1);
  await page.keyboard.press('Delete');
  const p2 = await steps(clip1);
  const nClips = await H(page, () => window.__432.getProject().clips.length);
  [ax, ay] = await centre(0, 0); [bx2, by2] = await centre(7, 15);
  await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(bx2, by2, { steps: 4 }); await page.mouse.up();
  await page.keyboard.press('Escape');
  const gone = !(await page.isVisible('[data-testid=step-selection]'));
  ok('Ctrl+C / Ctrl+V copies the selected hits (after an Alt-drag: the copies) into another clip; Delete clears just those hits (the clip stays); Esc deselects',
    p1[1] === '........g...g...' && p1[2] === '............g...' && p1[4] === '..........g.....' && p1[0] === '................' && p2.every((r) => /^\.+$/.test(r)) && nClips === 5 && gone, JSON.stringify({ p1: p1.slice(0, 5), p2: p2.slice(0, 5), nClips, gone }));

  // a plain click still toggles one step
  await H(page, (id) => window.__432.ui.set({ selectedClipIds: [id] }), clip0);
  await page.click('[data-testid=step-6-15]');
  const s5 = await steps();
  ok('A plain click still toggles a single step', s5[6] === '...............X', s5[6]);
  ok('No page errors during Stage 32', errors.length === 0, errors.slice(0, 3).join(' | '));
};
