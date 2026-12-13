// Stage 48 (BUILD_PROGRESS Stage 66): the top-bar speaker — listening volume and mute. Only how loud the app plays on
// this device: the song's master, the meters and exports are unchanged. Plus: the MIDI pill never wraps onto two lines.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[48] = async (browser) => {
  const { page, errors } = await open(browser);
  await H(page, () => localStorage.removeItem('432.listenVolume'));
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  await page.mouse.click(700, 300);
  const gain = () => H(page, () => new Promise((r) => setTimeout(() => r(window.__432.engine.listen.gain.value), 150)));
  const masterBefore = await H(page, () => window.__432.getProject().master.volume);
  const g0 = await gain(), icon0 = (await page.getAttribute('[data-testid=listen-mute]', 'data-level'));

  // click: mute → the output is silent but the meters still read the mix
  await page.keyboard.press('Space'); await page.waitForTimeout(500);
  await page.click('[data-testid=listen-mute]');
  const gm = await gain(), iconM = (await page.getAttribute('[data-testid=listen-mute]', 'data-level'));
  const meter = await H(page, async () => { const e = window.__432.engine; let m = 0; for (let i = 0; i < 20; i++) { const a = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(a); for (const v of a) m = Math.max(m, Math.abs(v)); await new Promise((r) => setTimeout(r, 40)); } return m; });
  await page.click('[data-testid=listen-mute]');
  const gu = await gain();
  await page.keyboard.press('Space');
  ok('Click the speaker to mute: 🔇, nothing comes out, the meters still show the mix; click again and it plays at the same level',
    g0 > 0.99 && icon0 === 'high' && !!(await page.$('[data-testid=listen-mute] svg.speakericon')) && gm < 0.001 && iconM === 'muted' && meter > 0.05 && gu > 0.99,
    `gain ${g0.toFixed(2)} → muted ${gm.toFixed(4)} → ${gu.toFixed(2)} · icons ${icon0}/${iconM} · meter while muted ${meter.toFixed(2)}`);

  // hover shows the slider; half volume is quieter here only
  await page.hover('[data-testid=speaker]');
  // really on screen (not clipped by the top bar): the slider is what's under the pointer at its centre; no native tooltip
  await page.waitForSelector('[data-testid=listen-volume]', { timeout: 2000 }).catch(() => {});
  const popVisible = await page.isVisible('[data-testid=listen-volume]') && await page.$eval('[data-testid=listen-volume]', (el) => {
    const r = el.getBoundingClientRect(); const top = document.querySelector('.topbar').getBoundingClientRect();
    return r.height > 0 && r.top >= top.bottom - 2 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el;
  }) && !(await page.getAttribute('[data-testid=listen-mute]', 'title'));
  await page.locator('[data-testid=listen-volume]').fill('0.5');
  const gh = await gain(), pct = (await page.textContent('[data-testid=listen-pct]')).trim(), iconH = (await page.getAttribute('[data-testid=listen-mute]', 'data-level'));
  const masterAfter = await H(page, () => window.__432.getProject().master.volume);
  // export at full level whatever the listening volume
  const peakExport = await H(page, async () => { const H = window.__432; const b = await H.renderProject(H.getProject(), { from: 0, to: 4, tail: 0 }); let m = 0; for (const v of b.getChannelData(0)) m = Math.max(m, Math.abs(v)); return m; });
  await page.locator('[data-testid=listen-volume]').fill('1');
  const peakFull = await H(page, async () => { const H = window.__432; const b = await H.renderProject(H.getProject(), { from: 0, to: 4, tail: 0 }); let m = 0; for (const v of b.getChannelData(0)) m = Math.max(m, Math.abs(v)); return m; });
  await page.locator('[data-testid=listen-volume]').fill('0.5');
  ok('Hovering shows the volume slider; 50% plays quieter here (🔉) but the song’s master and the exported WAV are unchanged',
    popVisible && Math.abs(gh - 0.25) < 0.02 && pct === '50%' && iconH === 'mid' && masterAfter === masterBefore && Math.abs(peakExport - peakFull) < 1e-6,
    `slider ${popVisible} · gain ${gh.toFixed(3)} · “${pct}” ${iconH} · master ${masterBefore} → ${masterAfter} · export peak ${peakExport.toFixed(3)} vs ${peakFull.toFixed(3)}`);

  // the level is remembered on this device; mute isn't (never open the app silently muted)
  await page.click('[data-testid=listen-mute]');
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  const after = await H(page, () => ({ vol: window.__432.ui.get().listenVolume, muted: window.__432.ui.get().listenMuted }));
  const gr = await gain();
  ok('After a reload the listening volume is kept (50%) but it is not muted', after.vol === 0.5 && !after.muted && Math.abs(gr - 0.25) < 0.02, JSON.stringify({ after, gain: gr }));
  await H(page, () => window.__432.C.setListening({ volume: 1, muted: false }));

  // the MIDI pill stays on one line, whatever the readout says
  await H(page, () => window.__432.ui.set({ midiStatus: 'MIDI: Keystation Mini 32 MK3 with a very long device name' }));
  await page.waitForSelector('[data-testid=midi-status]');
  const tabsH = () => page.$eval('.editor-tabs', (e) => e.getBoundingClientRect().height);
  const pillH = () => page.$eval('[data-testid=midi-status]', (e) => e.getBoundingClientRect().height);
  const h0 = await tabsH(), p0 = await pillH();
  const sizes = [];
  for (const v of [{ type: 'on', note: 60, velocity: 0.9 }, { type: 'other', text: 'Control 102 = 127 and some more words to make it long' }, { type: 'on', note: 127, velocity: 1 }]) {
    await H(page, (m) => { window.__432.C.handleMidi(m); if (m.type === 'on') window.__432.C.handleMidi({ type: 'off', note: m.note, velocity: 0 }); }, v);
    await page.waitForTimeout(80);
    sizes.push([await tabsH(), await pillH()]);
  }
  for (const w of [1280, 1024]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(150); sizes.push([await tabsH(), await pillH()]); }
  ok('The MIDI pill stays on one line: the editor tab bar keeps its height whatever note or message is shown (and at 1280 / 1024 px wide)',
    sizes.every(([t, p]) => Math.abs(t - h0) < 1 && Math.abs(p - p0) < 1), `tab bar ${h0}px / pill ${p0}px → ${sizes.map(([t, p]) => `${t}/${p}`).join(', ')}`);

  // Export WAV is a download icon with the words on hover
  await page.setViewportSize({ width: 1440, height: 900 });
  const ex = await page.$eval('[data-testid=export]', (b) => ({ text: b.textContent.trim(), svg: !!b.querySelector('svg'), title: b.title, label: b.getAttribute('aria-label'), w: b.getBoundingClientRect().width }));
  ok('Export WAV is a download icon (no words on the button); hovering says “Export WAV”', ex.text === '' && ex.svg && /^Export WAV/.test(ex.title) && ex.label === 'Export WAV' && ex.w < 50, JSON.stringify(ex));

  // Library: a folder icon; Projects live in it; the backup dot only shows when something needs you
  const lib = await page.$eval('[data-testid=library-open]', (b) => ({ svg: !!b.querySelector('svg.foldericon'), box: b.textContent.includes('▦') }));
  const pillShown = await page.isVisible('[data-testid=backup-status]');
  await page.click('[data-testid=library-open]');
  await page.click('[data-testid=library-nav-projects]');
  await page.waitForSelector('[data-testid=projects-panel]');
  const proj = await page.$eval('[data-testid=library-projects]', (e) => ({ rows: e.querySelectorAll('tbody tr').length, demo: !!e.querySelector('[data-testid=new-demo]'), open: e.textContent.includes('· open') }));
  await page.click('[data-testid=library-close]');
  // the song menu's “Manage songs & backups…” opens the same place
  await page.click('[data-testid=project-menu]'); await page.click('[data-testid=songs-manage]');
  const viaMenu = await page.isVisible('[data-testid=library-projects]') && !(await page.isVisible('.dialog'));
  await page.click('[data-testid=library-close]');
  ok('Library has a folder icon and a Projects section (open, new, restore, backups); the backup dot is gone from the top bar while all is well; “Manage songs & backups…” opens it',
    lib.svg && !lib.box && !pillShown && proj.rows >= 1 && proj.demo && proj.open && viaMenu, JSON.stringify({ lib, pillShown, proj, viaMenu }));

  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
