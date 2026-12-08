// Stage 27 (post-release; BUILD_PROGRESS Stage 30): tablets and phones. Tablets keep the desktop layout with a top bar that fits (less-used
// buttons in a ⋯ menu). Phones get one full-screen view at a time — Song, Edit, Mixer, Library — from a tab bar, a
// slim top bar, narrow track headers, and touch that works: tap a clip to select it, tap steps, double-tap a sound.
const { devices } = require('playwright');
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);
const overflow = (page) => H(page, () => ({ bar: document.querySelector('.topbar').scrollWidth - document.querySelector('.topbar').clientWidth, doc: document.documentElement.scrollWidth - innerWidth }));

stages[27] = async (browser) => {
  // ---- tablets
  const res = {};
  for (const [name, dev] of [['portrait', devices['iPad (gen 7)']], ['landscape', devices['iPad (gen 7) landscape']]]) {
    const { page, errors, ctx } = await open(browser, dev);
    res[name] = { ...(await overflow(page)), more: await page.isVisible('[data-testid=topbar-more]'), tabs: await page.isVisible('[data-testid=phone-tabs]'), export: await page.isVisible('[data-testid=export]'), errors: errors.length };
    if (name === 'portrait') {
      await page.tap('[data-testid=topbar-more]');
      res.menu = await page.$$eval('.menu button', (b) => b.map((x) => x.textContent));
    }
    await ctx.close();
  }
  ok('Tablets: the top bar fits in portrait and landscape (no sideways scrolling); the rest is in the ⋯ menu; desktop layout, no phone tabs',
    res.portrait.bar <= 0 && res.landscape.bar <= 0 && res.portrait.doc <= 0 && res.portrait.more && !res.portrait.tabs && res.portrait.export
      && res.menu.some((t) => /Import/.test(t)) && res.menu.some((t) => /Undo/.test(t)) && res.menu.some((t) => /Export options/.test(t)) && !res.portrait.errors && !res.landscape.errors,
    JSON.stringify(res));

  // ---- phone, portrait
  const { page, errors, ctx } = await open(browser, devices['iPhone 13']);
  const o = await overflow(page);
  const head = await page.$eval('.trackhead', (h) => h.getBoundingClientRect().width);
  ok('Phone: Song view with a tab bar, a top bar that fits, narrow track headers (the timeline gets most of the width)',
    o.bar <= 0 && o.doc <= 0 && (await page.isVisible('[data-testid=phone-tabs]')) && (await page.isVisible('[data-testid=arrangement]')) && !(await page.isVisible('[data-testid=editor]')) && head < 140,
    JSON.stringify({ ...o, head }));

  // tap a clip: selected (and stays selected); Edit shows its editor; tap a step
  await page.tap('[data-testid="clip-Groove A"]');
  const sel = await H(page, () => { const H = window.__432; const c = H.getProject().clips.find((x) => x.name === 'Groove A'); return H.ui.get().selectedClipIds.includes(c.id); });
  await page.tap('[data-testid=phone-tab-edit]');
  await page.waitForSelector('[data-testid=editor]');
  const step = () => H(page, () => window.__432.getProject().clips.find((x) => x.name === 'Groove A').steps[1][2]);
  const s0 = await step();
  await page.tap('[data-testid=step-1-2]');
  const s1 = await step();
  const gridFits = await page.$eval('[data-testid=row-1]', (r) => r.getBoundingClientRect().right <= innerWidth + 1);
  ok('Tap a clip to select it, Edit opens it full screen (Drums page), a tap sets a step, and the 16-step grid fits the width',
    sel && s0 !== s1 && gridFits && !(await page.isVisible('[data-testid=arrangement]')), JSON.stringify({ sel, s0, s1, gridFits }));

  // double-tap a sound card keeps it (touch)
  await page.tap('[data-testid=padsel-0]');
  const card = page.locator('[data-testid="sound-Punchy"]');
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(80);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].preset === 'punchy' || /Punchy/i.test(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].preset)), null, { timeout: 5000 }).catch(() => {});
  const kick = await H(page, () => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].preset);
  ok('Double-tap a sound to choose it (as double-click does with a mouse)', !!kick && /punchy/i.test(kick), JSON.stringify({ kick }));

  // Mixer and Library tabs; ⋯ menu
  await page.tap('[data-testid=phone-tab-mixer]');
  await page.waitForSelector('[data-testid=strip-Drums]');
  const nameH = await page.$eval('[data-testid=strip-Drums] .strip-name', (n) => n.getBoundingClientRect().height);
  await page.tap('[data-testid=phone-tab-library]');
  await page.waitForSelector('[data-testid=library-page]');
  const libOk = (await overflow(page)).doc <= 0;
  await page.tap('[data-testid=phone-tab-song]');
  await page.waitForSelector('[data-testid=arrangement]');
  await page.tap('[data-testid=topbar-more]');
  await page.fill('[data-testid=more-bpm]', '100');
  const bpm = await H(page, () => window.__432.getProject().bpm);
  await page.keyboard.press('Escape').catch(() => {});
  ok('Mixer tab (channel names shown), Library tab, back to Song; the ⋯ menu has the tempo and the rest of the top bar',
    nameH > 8 && libOk && bpm === 100, JSON.stringify({ nameH, libOk, bpm }));
  ok('No page errors on the phone (portrait)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();

  // ---- phone, landscape
  const L = await open(browser, devices['iPhone 13 landscape']);
  const ol = await overflow(L.page);
  await L.page.tap('[data-testid="clip-Groove A"]');
  await L.page.tap('[data-testid=phone-tab-edit]');
  await L.page.waitForSelector('[data-testid=pad-mute-0]');
  const msShown = await L.page.isVisible('[data-testid=pad-mute-0]');
  ok('Phone held sideways: tabs and a top bar that fit; the drum grid has room for mute / solo',
    ol.bar <= 0 && ol.doc <= 0 && (await L.page.isVisible('[data-testid=phone-tabs]')) && msShown && L.errors.length === 0, JSON.stringify({ ...ol, msShown, errors: L.errors.slice(0, 2) }));
  await L.ctx.close();
};
