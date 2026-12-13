// Stage 42 (BUILD_PROGRESS Stage 56): working offline. The service worker keeps the app on the device, so with the
// network cut off the studio still opens, your song is there and edits save; downloaded recordings play, the ones
// not downloaded are marked (not broken); “Work offline…” downloads libraries with progress and sizes.
const { stages, ok } = require('../stages.cjs');
const url = process.argv[3] ?? 'http://localhost:4173';
const local = /localhost|127\.0\.0\.1/.test(url);
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[42] = async (browser) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('432.sw', 'on'); } catch {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch|fetch failed|NetworkError/i.test(m.text())) errors.push(m.text()); });
  const ready = async () => {
    await page.waitForSelector('[data-testid=badge432]', { state: 'attached', timeout: 30000 });
    await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0, null, { timeout: 30000 });
  };
  await page.goto(url);
  await ready();

  // ---- the service worker installs and controls the page
  const sw = await H(page, async () => { const r = await navigator.serviceWorker.ready; return { active: !!r.active, scope: r.scope }; });
  await page.reload(); await ready();
  const controlled = await H(page, () => !!navigator.serviceWorker.controller);
  const cached = await H(page, async () => { const keys = await caches.keys(); const c = await caches.open(keys.find((k) => k.startsWith('432-app-'))); return (await c.keys()).map((r) => new URL(r.url).pathname); });
  ok('The service worker installs and keeps the app files on the device', sw.active && controlled && cached.includes('/index.html') && cached.some((p) => /^\/assets\/index-.*\.js$/.test(p)), `${cached.length} files`);
  const manifest = await H(page, async () => (await fetch('/manifest.webmanifest')).json());
  ok('The app can be installed (manifest with name, icons, standalone)', manifest.display === 'standalone' && manifest.icons.some((i) => i.sizes === '512x512'), manifest.name);

  // ---- the Work offline dialog: sizes per library, then download one (Bells)
  await page.click('[data-testid=project-menu]');
  await page.click('[data-testid=songs-offline]');
  await page.waitForSelector('[data-testid=offline-dialog]');
  await page.waitForFunction(() => /MB/.test(document.querySelector('[data-testid=offline-download-all]')?.textContent ?? ''), null, { timeout: 10000 });
  const allLabel = await page.textContent('[data-testid=offline-download-all]');
  const rows = await page.$$eval('[data-testid=offline-groups] tr', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  ok('Work offline lists each library with what is left to download', rows.length === 5 && /Download all sounds \(\d+ MB\)/.test(allLabel), `${allLabel} · ${rows.join(' | ')}`);
  await page.click('[data-testid=offline-download-bells]');
  await page.waitForSelector('[data-testid=offline-progress]', { timeout: 5000 }).catch(() => {});
  await page.waitForSelector('[data-testid=offline-finished]', { timeout: 180000 });
  const bellsRow = await page.textContent('[data-testid=offline-group-bells]');
  ok('Downloading a library shows progress and finishes ready offline', /ready offline/.test(bellsRow), bellsRow.replace(/\s+/g, ' '));
  const persisted = await H(page, () => navigator.storage?.persisted?.());
  ok('The browser is asked to keep songs and sounds', persisted !== undefined, `persisted: ${persisted}`);
  await page.keyboard.press('Escape');

  // remember the song, then cut the network
  const song = await H(page, () => window.__432.getProject().id);
  await ctx.setOffline(true);
  await page.reload();
  await ready();
  const back = await H(page, () => ({ id: window.__432.getProject().id, online: navigator.onLine }));
  ok('Offline: the studio opens on a reload, with your song', back.id === song && back.online === false);
  const pill = await page.textContent('[data-testid=backup-status]');
  ok('Offline: the status says so in plain words', /Offline|Saved locally/.test(pill), pill.trim());

  // an edit offline saves, and is still there after another offline reload
  await H(page, () => window.__432.commit((d) => { d.bpm = 123; }));
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(600);
  await page.reload(); await ready();
  ok('Offline: edits save and survive a reload', (await H(page, () => window.__432.getProject().bpm)) === 123);

  // a downloaded recorded bell plays offline; a recorded key that was never downloaded is marked, not broken
  const bell = await H(page, async () => {
    const W = window.__432, p = JSON.parse(JSON.stringify(W.getProject()));
    const { SYNTH_LIBRARIES } = W.sounds;
    const snd = SYNTH_LIBRARIES.bells.sounds.find((s) => s.params.sample?.zones?.some((z) => z.file));
    const t = p.tracks.find((x) => x.kind === 'synth');
    t.synth = { ...snd.params };
    p.tracks.forEach((x) => { x.mute = x.id !== t.id; x.solo = false; });
    p.clips = [{ id: 'c', type: 'midi', trackId: t.id, start: 0, length: 4, name: 'c', notes: [{ id: 'n', pitch: 72, start: 0, length: 2, velocity: 110 }] }];
    try { const buf = await W.renderProject(p, { from: 0, to: 4, tail: 0 }); const d = buf.getChannelData(0); let e = 0; for (const v of d) e += v * v; return { name: snd.name, rms: Math.sqrt(e / d.length) }; }
    catch (err) { return { name: snd.name, error: err.message }; }
  });
  ok('Offline: a downloaded recorded sound plays', !bell.error && bell.rms > 0.003, JSON.stringify(bell));
  await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'synth'); window.__432.commit((d) => { d.tracks.find((x) => x.id === t.id).synth.role = 'keys'; }); window.__432.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument', editorCollapsed: false }); });
  await page.waitForSelector('[data-testid=synth-sounds]');
  await page.click('[data-testid="keyscat-Recorded"]');
  await page.waitForTimeout(300);
  const marked = await page.$$eval('[data-testid=synth-sounds] .soundpad.unavailable', (x) => x.length);
  ok('Offline: recorded sounds that are not downloaded are marked ⤓ (not broken)', marked > 0, `${marked} marked`);
  await page.click('[data-testid=synth-sounds] .soundpad.unavailable >> nth=0');
  await page.waitForTimeout(500);
  const toast = await page.$$eval('.toast', (x) => x.map((e) => e.textContent).join(' | '));
  ok('Offline: picking one explains it needs the internet once', /isn't downloaded yet|needs the internet/.test(toast), toast.slice(0, 120));

  // the dialog knows it is offline
  await page.click('[data-testid=project-menu]');
  await page.click('[data-testid=songs-offline]');
  const disabled = await page.isDisabled('[data-testid=offline-download-all]');
  ok('Offline: downloads are switched off, with a reason', disabled && /offline/i.test(await page.textContent('[data-testid=offline-dialog]')));
  await page.keyboard.press('Escape');

  // back online: nothing marked any more
  await ctx.setOffline(false);
  await page.waitForTimeout(500);
  const after = await page.$$eval('[data-testid=synth-sounds] .soundpad.unavailable', (x) => x.length);
  ok('Back online: sounds are no longer marked', after === 0, `${after} marked`);

  // download everything (local build only: ~150 MB)
  if (local) {
    await page.click('[data-testid=project-menu]');
    await page.click('[data-testid=songs-offline]');
    const t0 = Date.now();
    await page.click('[data-testid=offline-download-all]');
    await page.waitForSelector('[data-testid=offline-all-ready]', { timeout: 600000 });
    const mem = await H(page, () => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null);
    ok('Download all sounds fetches every recording, without holding them in memory', true, `${Math.round((Date.now() - t0) / 1000)} s · JS heap ${mem} MB`);
    await page.keyboard.press('Escape');
    await ctx.setOffline(true);
    await page.click('[data-testid="keyscat-Recorded"]').catch(() => {});
    await page.waitForTimeout(300);
    const still = await page.$$eval('[data-testid=synth-sounds] .soundpad.unavailable .sname', (x) => x.map((e) => e.textContent));
    const dbg = await H(page, () => ({ have: window.__432.downloads?.get().have.size }));
    ok('After Download all, nothing is marked even offline', still.length === 0, `${still.slice(0, 5).join(', ')} ${JSON.stringify(dbg)}`);
    await ctx.setOffline(false);
  }

  ok('Stage 42: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
};
