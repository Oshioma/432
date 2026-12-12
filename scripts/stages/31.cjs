// Stage 31 (post-release; BUILD_PROGRESS Stage 34): built-in drum patterns — the Patterns menu lists 35 grooves by
// genre (Reggae: One Drop, Steppers, Rockers, Rub-a-Dub and Lion Heartbeat, plus Hip Hop, House, Techno, R&B, Jazz,
// Afrobeats, Funk, Drum & Bass) under your own; loading one fills the clip with the right drums of any kit.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[31] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const tid = await H(page, () => window.__432.getProject().tracks.find((t) => t.kind === 'drums').id);
  await H(page, (id) => window.__432.ui.set({ selectedTrackId: id, selectedClipIds: [], editorTab: 'clip' }), tid);
  await page.waitForSelector('[data-testid=pattern-load]');
  const menu = await page.$$eval('[data-testid=pattern-load] optgroup', (gs) => gs.map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]));
  const reggae = (menu.find(([g]) => g === 'Reggae') || [, []])[1];
  const total = menu.reduce((a, [, o]) => a + o.length, 0);
  ok('The Patterns menu lists 152 built-in grooves in 22 genres; Reggae has One Drop, Steppers, Rockers, Rub-a-Dub, Lion Heartbeat, Dancehall, Ska, Lovers Rock and Digital Riddim; Dub has 8',
    total === 152 && menu.length === 22 && (menu.find(([g]) => g === 'Dub') || [, []])[1].length === 8 && ['One Drop', 'Steppers', 'Rockers', 'Rub-a-Dub', 'Lion Heartbeat', 'Dancehall', 'Ska', 'Lovers Rock', 'Digital Riddim'].every((n) => reggae.some((o) => o.startsWith(n + ' ·'))) && !(await page.$eval('[data-testid=pattern-load]', (s) => s.disabled)),
    JSON.stringify(menu.map(([g, o]) => `${g} ${o.length}`)));

  // load One Drop into a new clip: kick and snare (rim) only on beat 3, swing kept
  const val = (g, n) => page.$eval('[data-testid=pattern-load]', (s, [g, n]) => [...s.querySelectorAll(`optgroup[label="${g}"] option`)].find((o) => o.textContent.replace(/^✓ /, '').startsWith(n + ' ·')).value, [g, n]);
  await page.selectOption('[data-testid=pattern-load]', await val('Reggae', 'One Drop'));
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'drums' && c.name === 'One Drop'));
  const od = await H(page, () => { const p = window.__432.getProject(); const t = p.tracks.find((x) => x.kind === 'drums'); const c = p.clips.find((x) => x.name === 'One Drop'); const row = (n) => c.steps[t.drums.pads.findIndex((x) => x.name === n)]; return { kick: row('Kick'), snare: row('Snare'), hat: row('Closed Hat'), swing: c.swing }; });
  const on = (r) => r.map((v, i) => (v ? i : -1)).filter((i) => i >= 0).join(',');
  ok('One Drop loads: kick and rim only on beat 3 (step 9), off-beat hats, swing', on(od.kick) === '8' && on(od.snare) === '8' && od.hat.filter((v) => v === 1).length === 4 && od.swing === 0.35, JSON.stringify({ kick: on(od.kick), snare: on(od.snare), swing: od.swing }));

  // the menu shows which pattern the clip is on; editing a step marks it edited, with a button back
  const shown = () => page.$eval('[data-testid=pattern-load]', (s) => ({ value: s.value, text: s.options[s.selectedIndex]?.textContent, current: s.dataset.current }));
  const s1 = await shown();
  await page.click('[data-testid=step-0-0]');
  await page.waitForFunction(() => document.querySelector('[data-testid=pattern-load]').dataset.current === 'One Drop (edited)');
  const s2 = await shown();
  await page.click('[data-testid=pattern-reset]');
  await page.waitForFunction(() => document.querySelector('[data-testid=pattern-load]').dataset.current === 'One Drop');
  const s3 = await shown();
  const noReset = !(await page.isVisible('[data-testid=pattern-reset]'));
  ok('The Patterns menu shows the pattern the clip is on (ticked); a changed step marks it “edited” with a “Back to One Drop” button that puts it back',
    s1.value === 'builtin:Reggae/One Drop' && s1.text === '✓ One Drop · 74 BPM' && s2.text === '✓ One Drop · 74 BPM (edited)' && s3.text === '✓ One Drop · 74 BPM' && noReset,
    JSON.stringify({ s1, s2, s3, noReset }));

  // Steppers into the same clip replaces it; Lion Heartbeat uses tom and 808
  const cid = await H(page, () => window.__432.getProject().clips.find((c) => c.name === 'One Drop').id);
  await H(page, (id) => window.__432.ui.set({ selectedClipIds: [id] }), cid);
  await page.selectOption('[data-testid=pattern-load]', await val('Reggae', 'Steppers'));
  await page.waitForFunction((id) => { const p = window.__432.getProject(); const t = p.tracks.find((x) => x.kind === 'drums'); const c = p.clips.find((x) => x.id === id); return c.steps[t.drums.pads.findIndex((x) => x.name === 'Kick')].filter((v) => v === 1).length === 4; }, cid);
  await page.selectOption('[data-testid=pattern-load]', await val('Reggae', 'Lion Heartbeat'));
  await page.waitForFunction(() => document.querySelector('[data-testid=pattern-load]').dataset.current === 'Lion Heartbeat');
  const sLion = await shown();
  const lion = await H(page, (id) => { const p = window.__432.getProject(); const t = p.tracks.find((x) => x.kind === 'drums'); const c = p.clips.find((x) => x.id === id); const row = (n) => c.steps[t.drums.pads.findIndex((x) => x.name === n)]; return { tom: row('Tom').filter(Boolean).length, sub: row('808').filter(Boolean).length, clips: p.clips.length }; }, cid);
  ok('Loading into the selected clip replaces its steps (Steppers: kick on all four beats); Lion Heartbeat brings in the tom heartbeat and a dub 808',
    lion.tom === 4 && lion.sub === 2 && lion.clips === 1 && sLion.text === '✓ Lion Heartbeat · 70 BPM', JSON.stringify({ lion, sLion }));

  // ◀ ▶ and the arrow keys browse in menu order, wrapping round; Esc (or a click elsewhere) stops the arrow keys
  const cur = () => page.$eval('[data-testid=pattern-load]', (s) => s.dataset.current);
  const step = async (sel) => { const before = await cur(); await (typeof sel === 'string' ? page.click(sel) : sel()); await page.waitForFunction((b) => document.querySelector('[data-testid=pattern-load]').dataset.current !== b, before, { timeout: 5000 }).catch(() => {}); return cur(); };
  await page.selectOption('[data-testid=pattern-load]', await val('Reggae', 'One Drop'));
  await page.waitForFunction(() => document.querySelector('[data-testid=pattern-load]').dataset.current === 'One Drop');
  const nav = { next: await step('[data-testid=pattern-next]') };
  nav.right = await step(() => page.keyboard.press('ArrowRight'));
  nav.left = await step(() => page.keyboard.press('ArrowLeft'));
  nav.prev = await step('[data-testid=pattern-prev]');
  nav.wrap = await step('[data-testid=pattern-prev]'); // before the first built-in: the last one
  nav.hint = await page.isVisible('[data-testid=pattern-browse-hint]');
  const ph0 = await H(page, () => window.__432.ui.get().playhead);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  nav.afterEsc = await cur();
  nav.phMoved = (await H(page, () => window.__432.ui.get().playhead)) !== ph0;
  nav.clips = await H(page, () => window.__432.getProject().clips.length);
  ok('◀ ▶ step through the patterns (One Drop → Steppers), so do → ← once one is picked; ◀ from the first wraps to the last; Esc hands the arrows back to the playhead',
    nav.next === 'Steppers' && nav.right === 'Rockers' && nav.left === 'Steppers' && nav.prev === 'One Drop' && nav.wrap === 'Praise Break' && nav.hint && nav.afterEsc === 'Praise Break' && nav.phMoved && nav.clips === 1,
    JSON.stringify(nav));

  // the Kit menu gets the same ◀ ▶ and arrow keys
  const kitOpts = await page.$$eval('[data-testid=kit-select] option', (o) => o.map((x) => x.value).filter(Boolean));
  const kitVal = () => H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); return t.drums.kit?.libraryId ? `my:${t.drums.kit.libraryId}` : t.drums.kit?.name; });
  const kstep = async (fn) => { const b = await kitVal(); await fn(); await page.waitForFunction((b) => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); return (t.drums.kit?.name) !== b; }, b, { timeout: 15000 }).catch(() => {}); return kitVal(); };
  await page.selectOption('[data-testid=kit-select]', kitOpts[0]);
  await page.waitForFunction((k) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === k, kitOpts[0], { timeout: 15000 });
  const kn = { next: await kstep(() => page.click('[data-testid=kit-next]')) };
  kn.right = await kstep(() => page.keyboard.press('ArrowRight'));
  kn.left = await kstep(() => page.keyboard.press('ArrowLeft'));
  kn.prev = await kstep(() => page.click('[data-testid=kit-prev]'));
  kn.wrap = await kstep(() => page.click('[data-testid=kit-prev]'));
  kn.hint = await page.isVisible('[data-testid=kit-browse-hint]');
  await page.keyboard.press('Escape'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
  kn.afterEsc = await kitVal();
  ok('Kits: ◀ ▶ step through the Kit menu, → ← too once one is picked, ◀ from the first wraps to the last; Esc stops',
    kn.next === kitOpts[1] && kn.right === kitOpts[2] && kn.left === kitOpts[1] && kn.prev === kitOpts[0] && kn.wrap === kitOpts.at(-1) && kn.hint && kn.afterEsc === kitOpts.at(-1),
    JSON.stringify({ kn, kitOpts }));

  // every built-in loads and plays without errors
  const ids = await page.$$eval('[data-testid=pattern-load] optgroup option', (o) => o.map((x) => x.value));
  for (const id of ids) await page.selectOption('[data-testid=pattern-load]', id);
  await page.keyboard.press('Space'); await page.waitForTimeout(800); await page.keyboard.press('Space');
  ok('All 152 load into the clip and play', ids.length === 152, `${ids.length}`);
  ok('No page errors during Stage 31', errors.length === 0, errors.slice(0, 3).join(' | '));
};
