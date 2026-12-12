// Stage 29 (post-release; BUILD_PROGRESS Stage 32): “My Tunes” is a tree — Recent (the last songs opened), then
// All tunes ▸ your folders ▸ songs, with unfiled songs underneath. Move a song with ⋯ or by dragging it onto a folder;
// Save As keeps the copy in the same folder; deleting a folder keeps its songs; search flattens the tree; which
// groups are open is remembered across a refresh. (Folders sync to the account like kits; that needs an account.)
const { devices } = require('playwright');
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[29] = async (browser) => {
  const { page, errors, ctx } = await open(browser);
  const answers = [];
  page.on('dialog', (d) => { if (d.type() === 'prompt') { const a = answers.shift(); a == null ? d.dismiss() : d.accept(a); } else d.accept(); });
  const name = () => H(page, () => window.__432.getProject().name);
  const panel = async () => {
    if (!(await page.isVisible('[data-testid=songs-panel]'))) await page.click('[data-testid=project-menu]');
    await page.waitForSelector('[data-testid=songs-panel]');
    if (!(await page.isVisible('[data-testid=songs-flyout]'))) await page.click('[data-testid=menu-mytunes]');
    await page.waitForSelector('[data-testid=songs-flyout] .songs-toggle');
  };
  const ids = (sel) => page.$$eval(sel, (r) => r.map((x) => x.dataset.testid));
  const demo = await name();

  // two new songs, named on first save
  for (const n of ['Alpha', 'Beta']) {
    await page.click('[data-testid=project-menu]'); await page.click('[data-testid=songs-new]');
    await page.waitForFunction(() => /^Untitled/.test(window.__432.getProject().name));
    answers.push(n); await page.keyboard.press('Control+s');
    await page.waitForFunction((n) => window.__432.getProject().name === n, n);
  }
  await panel();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid^="recent-"]').length >= 2);
  const recent = await ids('[data-testid^="recent-"]');
  const groups = await ids('.songs-toggle');
  ok('“Recent” lists the songs opened last, newest first, above “All tunes”; the demo song is left out of My Tunes',
    recent[0] === 'recent-Beta' && recent[1] === 'recent-Alpha' && !recent.includes(`recent-${demo}`) && groups[0] === 'group-recent' && groups[1] === 'group-mine', JSON.stringify({ recent, groups }));

  // make a folder, file a song with ⋯
  answers.push('Drafts'); await page.click('[data-testid=songs-new-folder]');
  await page.waitForSelector('[data-testid="folder-Drafts"]');
  await page.click('[data-testid="songmenu-Alpha"]');
  await page.click('[data-testid="move-Drafts"]');
  await page.waitForSelector('.songs-folder [data-testid="song-Alpha"]');
  const outside = await page.$$eval('.songs-section > .songs-sub > .songs-item [data-testid^="song-"]', (r) => r.map((x) => x.dataset.testid));
  const count = await page.$eval('[data-testid="folder-Drafts"]', (e) => e.textContent);
  ok('+ Folder makes a folder; ⋯ → Move files a song in it (and out of the loose list)',
    !outside.includes('song-Alpha') && outside.includes('song-Beta') && /Drafts\s*1$/.test(count.trim()), JSON.stringify({ outside, count }));

  // drag a song onto the folder (desktop)
  await page.locator('.songs-item:has([data-testid="song-Beta"])').dragTo(page.locator('[data-testid="folder-Drafts"]'));
  const dragged = await page.waitForSelector('.songs-folder [data-testid="song-Beta"]', { timeout: 3000 }).then(() => true, () => false);
  ok('Dragging a song onto a folder files it there', dragged);

  // Save As keeps the copy in the same folder
  await page.click('[data-testid="song-Alpha"]');
  await page.waitForFunction(() => window.__432.getProject().name === 'Alpha');
  await panel();
  answers.push('Alpha 2'); await page.click('[data-testid=save-as]');
  await page.waitForFunction(() => window.__432.getProject().name === 'Alpha 2');
  await panel();
  const copyIn = await page.waitForSelector('.songs-folder [data-testid="song-Alpha 2"]', { timeout: 3000 }).then(() => true, () => false);
  ok('Save As puts the copy in the same folder as the original', copyIn);

  // close the folder and Recent; both stay closed after a refresh
  await page.click('[data-testid="folder-Drafts"]');
  await page.click('[data-testid="group-recent"]');
  const hidden = !(await page.isVisible('[data-testid="song-Alpha"]')) && !(await page.isVisible('[data-testid^="recent-"]'));
  const dot = await page.isVisible('[data-testid="folder-Drafts"] .songs-dot');
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks);
  await panel();
  await page.waitForSelector('[data-testid="folder-Drafts"]');
  const after = { alpha: await page.isVisible('[data-testid="song-Alpha"]'), recent: await page.isVisible('[data-testid^="recent-"]'), mineOpen: await page.isVisible('[data-testid="folder-Drafts"]'), count: (await page.$eval('[data-testid="folder-Drafts"]', (e) => e.textContent)).trim() };
  ok('Folders and Recent open and close; what you left open (or closed) is remembered after a refresh; a closed folder marks the open song',
    hidden && dot && !after.alpha && !after.recent && after.mineOpen && /3$/.test(after.count), JSON.stringify({ hidden, dot, after }));

  // search flattens the tree and says where a song is
  await page.fill('[data-testid=songs-search]', 'alpha');
  await page.waitForFunction(() => document.querySelectorAll('.songs-row').length === 2);
  const where = await page.$eval('[data-testid="song-Alpha"]', (e) => e.textContent);
  await page.fill('[data-testid=songs-search]', '');
  ok('Search finds songs inside closed folders and shows the folder', /in Drafts/.test(where), where);

  // delete the folder: its songs go back to All tunes, none deleted
  await page.click('[data-testid="foldermenu-Drafts"]');
  await page.click('[data-testid=folder-delete]');
  await page.waitForSelector('[data-testid="folder-Drafts"]', { state: 'detached' });
  const loose = await ids('[data-testid^="song-"]');
  ok('Deleting a folder keeps its songs (they go back to All tunes)',
    ['song-Alpha', 'song-Alpha 2', 'song-Beta'].every((x) => loose.includes(x)) && !loose.includes(`song-${demo}`), JSON.stringify(loose));

  // open from Recent
  await page.click('[data-testid="group-recent"]');
  await page.click('[data-testid="recent-Beta"]');
  await page.waitForFunction(() => window.__432.getProject().name === 'Beta');
  ok('One click on a Recent song opens it', true);
  ok('No page errors during Stage 29', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();

  // phone: ⋯ menu is reachable and the panel still fits
  const P = await open(browser, devices['iPhone 13']);
  await P.page.evaluate(() => window.__432.commit((d) => { d.name = 'Phone Song'; })); // a song of your own (demos aren't in My Tunes)
  await P.page.tap('[data-testid=project-menu]'); await P.page.tap('[data-testid=menu-mytunes]');
  await P.page.waitForSelector('[data-testid^="songmenu-"]');
  await P.page.tap('[data-testid^="songmenu-"]');
  await P.page.waitForSelector('[data-testid=songs-move-menu]');
  const box = await P.page.$eval('[data-testid=songs-panel]', (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth }; });
  const btn = await P.page.$eval('[data-testid^="songmenu-"]', (e) => e.getBoundingClientRect().width);
  ok('On a phone the ⋯ Move menu opens with a finger-sized button and the panel fits', box.l >= 0 && box.r <= box.w && btn >= 36 && P.errors.length === 0, JSON.stringify({ box, btn }));
  await P.ctx.close();
};
