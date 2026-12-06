// One browser profile, 4 tabs of the studio, signed in. New project in tab 1, edits, focus changes:
// no tab may report "changed on two devices"; the cloud copy must match the last local edit.
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:4173';
const { A_EMAIL, A_PASS } = process.env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const tab = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(url); await p.waitForFunction(() => window.__432?.getProject() && window.__432cloud?.syncStore.get().authReady); return p; };
  const t1 = await tab();
  await t1.evaluate(async ([e, pw]) => { const { error } = await window.__432cloud.supabase.auth.signInWithPassword({ email: e, password: pw }); if (error) throw error; for (let i = 0; i < 50 && !window.__432cloud.syncStore.get().user; i++) await new Promise((r) => setTimeout(r, 100)); }, [A_EMAIL, A_PASS]);
  const tabs = [t1, await tab(), await tab(), await tab()];
  const results = [];
  for (let round = 0; round < 3; round++) {
    const t = tabs[round % tabs.length];
    await t.bringToFront();
    await t.click('[data-testid=project-menu]'); await t.click('text=New empty project');
    await t.waitForFunction(() => window.__432.getProject().clips.length === 0);
    const id = await t.evaluate(() => window.__432.getProject().id);
    await sleep(400);
    await t.evaluate((r) => window.__432.commit((d) => { d.bpm = 101 + r; }), round);
    for (const o of tabs) { await o.bringToFront(); await o.evaluate(() => window.dispatchEvent(new Event('focus'))); await sleep(150); }
    await t.bringToFront();
    await t.waitForFunction((pid) => window.__432cloud.syncStore.get().status[pid]?.state === 'backed-up' || window.__432cloud.syncStore.get().status[pid]?.state === 'conflict', id, { timeout: 60000 }).catch(() => {});
    await sleep(2500);
    const states = await Promise.all(tabs.map((o) => o.evaluate((pid) => window.__432cloud.syncStore.get().status[pid]?.state ?? 'n/a', id)));
    const dialogs = await Promise.all(tabs.map((o) => o.evaluate(() => window.__432.ui.get().dialog)));
    const cloud = await t.evaluate(async (pid) => { const { data } = await window.__432cloud.supabase.from('projects').select('revision,data').eq('id', pid).maybeSingle(); return data && { rev: data.revision, bpm: data.data.bpm }; }, id);
    results.push({ round, states, dialogs, cloud });
    const pass = !states.includes('conflict') && !dialogs.includes('conflict') && cloud?.bpm === 101 + round;
    console.log(`${pass ? 'PASS' : 'FAIL'}  new project in tab ${round % tabs.length + 1}, 4 tabs open: no false conflict, cloud has the latest edit  — ${JSON.stringify({ states, dialogs, cloud })}`);
  }
  console.log(`${errors.length ? 'FAIL' : 'PASS'}  no page errors ${errors.slice(0, 2).join(' | ')}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
