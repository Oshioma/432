// Stage 33 (post-release; BUILD_PROGRESS Stage 35b): box select in the piano roll. Drag on empty grid to select every
// note the box touches (Shift adds); arrows nudge (up/down a semitone, Shift an octave; left/right a grid step);
// a click still adds a note; Alt + drag draws one and stretches it.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[33] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.click('[data-testid=add-synth]');
  await page.waitForFunction(() => window.__432.getProject().tracks.some((t) => t.kind !== 'drums'));
  await H(page, () => {
    const { commit, getProject, ui } = window.__432; const s = getProject().tracks.find((t) => t.kind !== 'drums');
    const n = (id, pitch, start) => ({ id, pitch, start, length: 0.5, velocity: 100 });
    commit((d) => { d.clips.push({ id: 'clp_pr', type: 'midi', trackId: s.id, name: 'Chord run', start: 0, length: 4, notes: [n('a', 60, 0), n('b', 64, 1), n('c', 67, 2), n('d', 72, 3)] }); });
    ui.set({ selectedTrackId: s.id, selectedClipIds: ['clp_pr'], selectedNoteIds: [], editorTab: 'clip' });
  });
  await page.waitForSelector('[data-testid=piano-grid] .note');
  const notes = () => H(page, () => Object.fromEntries(window.__432.getProject().clips.find((c) => c.id === 'clp_pr').notes.map((n) => [n.id, `${n.pitch}@${n.start}/${n.length}`])));
  const selIds = () => H(page, () => [...window.__432.ui.get().selectedNoteIds].sort().join(''));
  const box = async (i) => (await page.$$('[data-testid=piano-grid] .note'))[i].boundingBox();
  const [A, B, Cn] = [await box(0), await box(1), await box(2)];
  // from empty space up-right of G4 to below-left of C4: C4, E4, G4 — not C5
  const sx = Cn.x + Cn.width + 6, sy = Cn.y - 6, ex = A.x + 3, ey = A.y + A.height + 6;
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move((sx + ex) / 2, (sy + ey) / 2, { steps: 4 });
  const shown = await page.isVisible('[data-testid=note-marquee]');
  await page.mouse.move(ex, ey, { steps: 4 }); await page.mouse.up();
  const s1 = await selIds(), n1 = await notes();
  ok('Dragging a box on empty grid selects the notes it touches (C4, E4, G4 — not C5); no note added, none moved',
    shown && s1 === 'abc' && Object.keys(n1).length === 4 && n1.a === '60@0/0.5' && !(await page.isVisible('[data-testid=note-marquee]')), JSON.stringify({ shown, s1, n1 }));

  // arrows: up a semitone, Shift+up an octave, right one grid step; the playhead stays
  const ph0 = await H(page, () => window.__432.ui.get().playhead);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Shift+ArrowUp'); await page.keyboard.press('ArrowRight');
  const n2 = await notes(), ph1 = await H(page, () => window.__432.ui.get().playhead);
  const step = parseFloat(n2.a.split('@')[1]);
  ok('Arrow keys move the selected notes (up 1, Shift+up 12, right one grid step); C5 and the playhead stay put',
    n2.a.startsWith('73@') && n2.b.startsWith('77@') && n2.c.startsWith('80@') && step > 0 && n2.b === `77@${1 + step}/0.5` && n2.d === '72@3/0.5' && ph0 === ph1, JSON.stringify({ n2, ph0, ph1 }));

  // Shift-drag adds C5
  const D = await box(3);
  await page.keyboard.down('Shift');
  await page.mouse.move(D.x + D.width + 8, D.y - 8); await page.mouse.down(); await page.mouse.move(D.x + 2, D.y + D.height + 4, { steps: 5 }); await page.mouse.up();
  await page.keyboard.up('Shift');
  const s3 = await selIds();
  // a plain click on empty space adds a note (selected); Alt-drag draws a longer one
  const g = await page.locator('[data-testid=piano-grid]').boundingBox();
  const empty = { x: D.x - 2 * D.width, y: D.y + 4 * D.height };
  // with notes selected, a click on empty grid only lets go of them; the next click adds a note
  await page.mouse.click(empty.x, empty.y);
  const away = { n: Object.keys(await notes()).length, sel: (await H(page, () => window.__432.ui.get().selectedNoteIds)).length };
  await page.mouse.click(empty.x, empty.y);
  const n4 = await notes(), s4 = (await H(page, () => window.__432.ui.get().selectedNoteIds)).length;
  // click the new (selected) note again: it goes; make it again for the next checks
  const made = await H(page, () => window.__432.ui.get().selectedNoteIds[0]);
  const nb = await page.locator('[data-testid=piano-grid] .note.sel').boundingBox();
  await page.mouse.click(nb.x + 3, nb.y + nb.height / 2);
  const gone = await H(page, (id) => !window.__432.getProject().clips.find((c) => c.id === 'clp_pr').notes.some((n) => n.id === id), made);
  // an unselected note: the first click selects it, the second deletes it
  await page.mouse.click(empty.x, empty.y); // nothing selected now → adds
  await page.mouse.click(empty.x, empty.y + 2 * D.height); // an empty spot inside the clip: lets go of it
  const lone = await H(page, () => window.__432.getProject().clips.find((c) => c.id === 'clp_pr').notes.at(-1).id);
  const lb = await page.locator('[data-testid=piano-grid] .note').last().boundingBox();
  await page.mouse.click(lb.x + 3, lb.y + lb.height / 2);
  const firstClick = await H(page, (id) => ({ sel: window.__432.ui.get().selectedNoteIds.join() === id, there: window.__432.getProject().clips.find((c) => c.id === 'clp_pr').notes.some((n) => n.id === id) }), lone);
  await page.mouse.click(lb.x + 3, lb.y + lb.height / 2);
  const secondClick = await H(page, (id) => window.__432.getProject().clips.find((c) => c.id === 'clp_pr').notes.some((n) => n.id === id), lone);
  ok('Clicking empty grid with notes selected only deselects (no new note); a note you just made goes with one more click; an unselected note: first click selects, second deletes',
    away.n === 4 && away.sel === 0 && Object.keys(n4).length === 5 && s4 === 1 && gone && firstClick.sel && firstClick.there && !secondClick,
    JSON.stringify({ away, n4: Object.keys(n4).length, s4, gone, firstClick, secondClick }));
  await page.mouse.click(empty.x, empty.y); // add it back: 5 notes, selected
  await page.keyboard.down('Alt');
  await page.mouse.move(empty.x, empty.y + 3 * D.height); await page.mouse.down(); await page.mouse.move(empty.x + 4 * D.width, empty.y + 3 * D.height, { steps: 5 }); await page.mouse.up();
  await page.keyboard.up('Alt');
  const n5 = await notes();
  const longest = Math.max(...Object.values(n5).map((v) => parseFloat(v.split('/')[1])));
  ok('Shift + drag adds to the selection; Alt + drag draws a note and stretches it',
    s3 === 'abcd' && Object.keys(n5).length === 6 && longest > 0.5 && g.width > 0, JSON.stringify({ s3, count4: Object.keys(n4).length, s4, count5: Object.keys(n5).length, longest }));

  // box-select everything and Delete removes only the notes (the clip stays)
  const D2 = await box(3); // start inside the clip's 4 beats (past them the grid is not the clip's)
  await page.mouse.move(D2.x + D2.width + 8, g.y + 30); await page.mouse.down(); await page.mouse.move(g.x + 30, g.y + g.height - 30, { steps: 6 }); await page.mouse.up();
  const sAll = (await H(page, () => window.__432.ui.get().selectedNoteIds)).length;
  await page.keyboard.press('Delete');
  const left = await H(page, () => ({ clips: window.__432.getProject().clips.length, notes: window.__432.getProject().clips.find((c) => c.id === 'clp_pr').notes.length }));
  ok('A big box selects every note inside it; Delete removes those notes and keeps the clip', sAll >= 4 && left.clips === 1 && left.notes === 6 - sAll, JSON.stringify({ sAll, left }));
  ok('No page errors during Stage 33', errors.length === 0, errors.slice(0, 3).join(' | '));
};
