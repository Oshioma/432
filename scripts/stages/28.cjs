// Stage 28 (post-release; BUILD_PROGRESS Stage 31): saving an untitled song asks for its name; clicking the song name
// opens the song menu; “My Tunes” shows every song newest first (folders and Recent are stage 29), one click to open, with search (kept across a refresh). Signed-in
// auto backup of every song and sound needs an account and is covered by the cloud scripts, not here.
const { devices } = require('playwright');
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[28] = async (browser) => {
  const { page, errors, ctx } = await open(browser);
  let answer = null, prompts = [];
  page.on('dialog', (d) => { if (d.type() === 'prompt') { prompts.push(d.message()); answer === null ? d.dismiss() : d.accept(answer); } else d.accept(); });
  const name = () => H(page, () => window.__432.getProject().name);

  // ---- untitled → asks for a name
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const startName = await name();
  answer = 'Beat Tape';
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => window.__432.getProject().name === 'Beat Tape');
  const toast1 = await page.waitForSelector('.toast:has-text("Saved on this device")', { timeout: 3000 }).then(() => true, () => false);
  const asked = prompts.length;
  await page.keyboard.press('Control+s'); await page.waitForTimeout(300);
  ok('Saving an “Untitled song” asks for its name and saves it under that name; a named song saves without asking',
    /^Untitled/.test(startName) && toast1 && asked === 1 && prompts.length === 1 && (await name()) === 'Beat Tape', JSON.stringify({ startName, asked, after: prompts.length }));

  // cancel: stays untitled, still saved
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => /^Untitled/.test(window.__432.getProject().name));
  answer = null; prompts = [];
  await page.click('[data-testid=project-menu]'); await page.click('[data-testid=save-now]');
  const toast2 = await page.waitForSelector('.toast:has-text("Saved on this device")', { timeout: 3000 }).then(() => true, () => false);
  ok('Save from the songs menu asks too; Cancel keeps “Untitled song” and still saves', prompts.length === 1 && toast2 && /^Untitled/.test(await name()), JSON.stringify({ prompts: prompts.length, toast2 }));

  // ---- the songs folder
  await page.click('[data-testid=project-menu]');
  await page.waitForSelector('[data-testid=songs-panel]');
  const menuOrder = await page.$$eval('.sm-list .sm-item', (b) => b.map((x) => x.dataset.testid));
  await page.hover('[data-testid=menu-mytunes]');
  await page.waitForFunction(() => document.querySelectorAll('.songs-row').length >= 2);
  const rows = await page.$$eval('[data-testid^="song-"]', (r) => r.map((x) => x.dataset.testid.slice(5)));
  const current = await page.$eval('[data-testid^="song-"].on', (r) => r.dataset.testid.slice(5));
  await page.click('[data-testid="song-Beat Tape"]');
  await page.waitForFunction(() => window.__432.getProject().name === 'Beat Tape');
  ok('Clicking the song name opens the menu: My Tunes, Demo songs, then New / Save / Save As / Rename and the rest; hovering My Tunes shows your songs to the right (newest first, the open one marked; demo songs are not in it); one click opens an old song',
    menuOrder.slice(0, 6).join() === 'menu-mytunes,menu-demos,songs-new,save-now,save-as,songs-rename' && rows.length >= 2 && !rows.some((r) => r.startsWith('Demo ·')) && rows.includes('Beat Tape') && /^Untitled/.test(current) && rows[0] === current && !(await page.isVisible('[data-testid=songs-panel]')), JSON.stringify({ menuOrder, rows, current }));

  // search, kept across a refresh
  await page.click('[data-testid=project-menu]'); await page.click('[data-testid=menu-mytunes]');
  await page.waitForFunction(() => document.querySelectorAll('.songs-row').length >= 2);
  await page.fill('[data-testid=songs-search]', 'beat');
  await page.waitForFunction(() => document.querySelectorAll('.songs-row').length === 1);
  const found = await page.$$eval('.songs-row', (r) => r.map((x) => x.dataset.testid));
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks.length);
  await page.click('[data-testid=project-menu]'); await page.click('[data-testid=menu-mytunes]');
  const kept = await page.inputValue('[data-testid=songs-search]');
  await page.fill('[data-testid=songs-search]', '');
  await page.keyboard.press('Escape');
  const subClosed = !(await page.isVisible('[data-testid=songs-flyout]')) && (await page.isVisible('[data-testid=songs-panel]'));
  await page.keyboard.press('Escape');
  const closed = !(await page.isVisible('[data-testid=songs-panel]'));
  ok('Find a song by name; the search survives a refresh; Esc closes My Tunes, then the menu', found.join() === 'song-Beat Tape' && kept === 'beat' && subClosed && closed, JSON.stringify({ found, kept, subClosed, closed }));
  ok('No page errors during Stage 28', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();

  // ---- phone: the folder fits the screen
  const P = await open(browser, devices['iPhone 13']);
  await P.page.evaluate(() => window.__432.commit((d) => { d.name = 'Phone Song'; })); // a song of your own (demos aren't in My Tunes)
  await P.page.tap('[data-testid=project-menu]');
  await P.page.waitForSelector('[data-testid=songs-panel]');
  await P.page.tap('[data-testid=menu-mytunes]');
  await P.page.waitForSelector('[data-testid=songs-flyout] .songs-row');
  const menuHidden = !(await P.page.isVisible('[data-testid=menu-demos]'));
  await P.page.tap('[data-testid=songs-flyout] .sm-back');
  const back = await P.page.isVisible('[data-testid=menu-demos]');
  const box = await P.page.$eval('[data-testid=songs-panel]', (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; });
  ok('On a phone the menu fits the screen; tapping My Tunes opens the songs in its place, with a Back button', menuHidden && back && box.l >= 0 && box.r <= box.w && box.b <= box.h && P.errors.length === 0, JSON.stringify({ box, menuHidden, back }));
  await P.ctx.close();
};
