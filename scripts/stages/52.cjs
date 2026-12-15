// Stage 52 (BUILD_PROGRESS Stage 73): one-click drum looks at the end of every step row.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[52] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.setViewportSize({ width: 1440, height: 900 });
  const tid = await H(page, async () => {
    const A = window.__432, t = A.getProject().tracks.find((x) => x.kind === 'drums'); A.C.setDrumKit(t.id, 'Glued Mix');
    const c = A.getProject().clips.find((x) => x.trackId === t.id); A.ui.set({ selectedTrackId: t.id, selectedClipIds: [c.id], editorTab: 'clip' });
    await new Promise((r) => setTimeout(r, 600)); return t.id;
  });
  const rows = await H(page, () => [...document.querySelectorAll('[data-testid^=looks-]')].map((td) => td.querySelectorAll('button.look').length));
  const kickLooks = await H(page, () => [...document.querySelectorAll('[data-testid=looks-0] button')].map((b) => b.textContent));
  const glued = await H(page, () => ({ snare: document.querySelector('[data-testid=looks-1] .look.on')?.textContent, hat: document.querySelector('[data-testid=looks-3] .look.on')?.textContent }));
  const fits = await H(page, () => { const g = document.querySelector('.gridwrap'); return g.scrollWidth <= g.clientWidth + 1; });
  ok('Every drum row ends with its own looks (2 for the kick, 3 for the rest); Glued Mix shows Plate on the snare and Thin on the hats; they fit at 1440 px',
    rows.length >= 8 && rows[0] === 2 && rows.slice(1).every((n) => n === 3) && kickLooks.join() === 'Punch,Boom' && glued.snare === 'Plate' && glued.hat === 'Thin' && fits, JSON.stringify({ rows, kickLooks, glued, fits }));

  const fx = () => H(page, (id) => (window.__432.getProject().tracks.find((x) => x.id === id).drums.pads[0].fx || []).map((f) => `${f.type}:${f.preset}`).join('+'), tid);
  const kickPeak = () => H(page, async (id) => { const A = window.__432, pr = JSON.parse(JSON.stringify(A.getProject())); const t = pr.tracks.find((x) => x.id === id); pr.tracks = [t]; pr.clips = pr.clips.filter((c) => c.trackId === id).slice(0, 1); pr.clips[0].start = 0; pr.clips[0].steps = pr.clips[0].steps.map((r, i) => r.map((_, s) => (i === 0 && s === 0 ? 1 : 0))); const b = await A.renderProject(pr, { from: 0, to: 4, tail: 0 }); let e = 0; for (const v of b.getChannelData(0)) e += v * v; return Math.sqrt(e / b.length); }, tid);
  const f0 = await fx(), e0 = await kickPeak();
  await page.click('[data-testid="look-0-Punch"]');
  const f1 = await fx(), e1 = await kickPeak(), on1 = await page.getAttribute('[data-testid="look-0-Punch"]', 'aria-pressed');
  await page.click('[data-testid="look-0-Boom"]');
  const f2 = await fx(), on2 = await H(page, () => [...document.querySelectorAll('[data-testid=looks-0] .look.on')].map((b) => b.textContent));
  await page.click('[data-testid="look-0-Boom"]');
  const f3 = await fx();
  ok('Clicking a look swaps the kick’s effects (and its sound); another look swaps again (one on at a time); clicking the lit one puts back the kit’s own Drive',
    f0 === 'drive:Hot' && f1 === 'punch:Snap+compress:Keep the Attack' && on1 === 'true' && Math.abs(e1 - e0) > 1e-4 && f2 === 'punch:Boom+drive:Warm Tape' && on2.join() === 'Boom' && f3 === 'drive:Hot',
    JSON.stringify({ f0, f1, f2, f3, on2, e0: +e0.toFixed(4), e1: +e1.toFixed(4) }));

  await page.click('[data-testid="look-0-Boom"]');
  await page.keyboard.press('Control+z');
  const fu = await fx();
  await page.click('[data-testid="look-0-Punch"]');
  const badge = await page.textContent('[data-testid=fxbadge-0]');
  const edited = await H(page, (id) => { const A = window.__432; A.commit((d) => { d.tracks.find((x) => x.id === id).drums.pads[0].fx[0].params.mix = 0.3; }); return new Promise((r) => setTimeout(() => r(document.querySelectorAll('[data-testid=looks-0] .look.on').length), 100)); }, tid);
  ok('Ctrl+Z undoes a look; the FX badge counts its effects; tweaking them in the FX panel makes them yours (no look lit)',
    fu === 'drive:Hot' && /FX 2/.test(badge) && edited === 0, JSON.stringify({ fu, badge, edited }));
  // narrower screens: one compact Look menu per row (same looks)
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(200);
  const chipsHidden = !(await page.isVisible('[data-testid="look-0-Punch"]'));
  await page.selectOption('[data-testid=look-select-0]', 'Boom');
  const ft = await fx();
  const fitsNarrow = await H(page, () => { const g = document.querySelector('.gridwrap'); return g.scrollWidth <= g.clientWidth + 1; });
  ok('Below 1350 px each row has one compact Look menu instead (it swaps the same way) and the grid still fits',
    chipsHidden && ft === 'punch:Boom+drive:Warm Tape' && fitsNarrow, JSON.stringify({ chipsHidden, ft, fitsNarrow }));
  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
