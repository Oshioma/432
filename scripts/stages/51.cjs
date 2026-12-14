// Stage 51 (BUILD_PROGRESS Stage 72): the sign-in box remembers your email on this device (and can forget it).
const { stages, open, ok } = require('../stages.cjs');

stages[51] = async (browser) => {
  const { page, errors } = await open(browser);
  // (set directly: a real sign-in would send an email)
  await page.evaluate(() => localStorage.setItem('432.rememberedEmail', 'test-remember@example.com'));
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  await page.click('[data-testid=account]');
  await page.waitForSelector('[data-testid=email]');
  const shown = await page.inputValue('[data-testid=email]');
  const note = await page.isVisible('[data-testid=email-remembered]');
  // after a reload (and a sign-out clears drafts, not this) it is still there
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('432studio:draft:')) localStorage.removeItem(k); });
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  await page.click('[data-testid=account]'); await page.waitForSelector('[data-testid=email]');
  const again = await page.inputValue('[data-testid=email]');
  ok('The sign-in box is filled in with the email remembered on this device, even after drafts are cleared (sign-out)',
    shown === 'test-remember@example.com' && note && again === shown, JSON.stringify({ shown, note, again }));
  await page.click('[data-testid=email-forget]');
  const after = { box: await page.inputValue('[data-testid=email]'), stored: await page.evaluate(() => localStorage.getItem('432.rememberedEmail')) };
  ok('“Forget” clears it from the box and from this device', after.box === '' && after.stored === null, JSON.stringify(after));
  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
