// Stage 26 (post-release; BUILD_PROGRESS Stage 29): the Library page. A Library button at the right of the top bar opens a page with your
// kits, drum patterns and sounds (search, sort, sections); from it you put a kit / pattern / sound on a track of the
// open project, preview it, rename, duplicate and delete. Esc / Back to project return to the arrangement; the page
// never edits the arrangement through shortcuts.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[26] = async (browser) => {
  const { page, errors } = await open(browser);
  let answer = '';
  page.on('dialog', (d) => d.type() === 'prompt' ? d.accept(answer) : d.accept());
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);

  // ---- button + empty page
  const btn = await page.$eval('[data-testid=library-open]', (b) => { const r = b.getBoundingClientRect(); return { x: r.x, w: window.innerWidth, text: b.textContent }; });
  await page.click('[data-testid=library-open]');
  await page.waitForSelector('[data-testid=library-page]');
  ok('A Library button sits at the right of the top bar and opens the Library page in place of the arrangement (empty to start)',
    btn.x > btn.w / 2 && /Library/.test(btn.text) && (await page.isVisible('[data-testid=library-empty]')) && !(await page.$('.arrangement, [data-testid=arrangement]')),
    JSON.stringify(btn));

  // ---- something in the library: a kit, a pattern, a Keys sound, a snare sound
  const ids = await H(page, async () => {
    const H = window.__432, K = window.__432cloud;
    const p = H.getProject(), drums = p.tracks.find((x) => x.kind === 'drums'), keys = p.tracks.find((x) => x.kind === 'synth');
    H.commit((d) => { d.tracks.find((x) => x.id === drums.id).drums.pads[0].gain = 1.3; });
    const kit = await H.C.saveKitAs(drums.id, 'Studio Kit');
    H.commit((d) => { d.clips.push({ id: 'clp_t26', type: 'drums', trackId: drums.id, name: 'Beat', start: 0, length: 4, steps: d.tracks.find((x) => x.id === drums.id).drums.pads.map((_, i) => { const r = new Array(16).fill(0); if (i === 0) { r[0] = 1; r[4] = 1; r[8] = 1; r[12] = 1; } if (i === 1) { r[4] = 1; r[12] = 0.5; } return r; }), patternOffset: 0 }); });
    const pat = await H.C.savePatternAs('clp_t26', 'Four Floor');
    H.commit((d) => { d.clips = d.clips.filter((c) => c.id !== 'clp_t26'); });
    const glass = await K.saveCustomSynth('keys', 0, 'Glass Keys', { ...JSON.parse(JSON.stringify(keys.synth)), cutoff: 2222 });
    const crack = await K.saveCustomSound('snare', 0, 'Crack', { ...JSON.parse(JSON.stringify(drums.drums.pads[1])), decay: 0.11 });
    // the drum track leaves the saved kit, so “Use” has something to do
    return { kit, pat, glass: glass.id, crack: crack.id, drums: drums.id, keys: keys.id };
  });
  await page.click('[data-testid=library-close]');
  await H(page, () => window.__432.ui.set({ selectedTrackId: window.__432.getProject().tracks.find((x) => x.kind === 'drums').id, editorTab: 'instrument' }));
  await page.selectOption('[data-testid=kit-select]', 'Acoustic');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Acoustic');
  await page.click('[data-testid=library-open]');
  await page.waitForSelector('[data-testid="lib-kit-Studio Kit"]');
  const counts = await page.$$eval('[data-testid^=library-nav-]', (b) => b.map((x) => x.textContent));
  const shown = await H(page, () => ({
    kit: !!document.querySelector('[data-testid="lib-kit-Studio Kit"]'), pat: !!document.querySelector('[data-testid="lib-pattern-Four Floor"]'),
    glass: !!document.querySelector('[data-testid="lib-sound-Glass Keys"]'), crack: !!document.querySelector('[data-testid="lib-sound-Crack"]'),
    grid: [...document.querySelectorAll('[data-testid="lib-pattern-Four Floor"] .lib-step-row')].map((r) => [...r.querySelectorAll('i')].map((i) => i.className[0] ?? '.').join('')),
  }));
  ok('The page lists My kits, My patterns (with a step grid, soft hits shown) and your sounds, with counts per section',
    shown.kit && shown.pat && shown.glass && shown.crack && counts.filter((c) => !c.startsWith('Projects')).join('|') === 'Everything4|Kits1|Drum patterns1|Sounds2' && shown.grid[0] === 'h...h...h...h...' && shown.grid[1] === 'b...h...b...s...',
    JSON.stringify({ counts, shown }));

  // ---- search survives a refresh; sections
  await page.fill('[data-testid=library-search]', 'glass');
  const searched = await page.$$eval('.lib-card, .lib-row', (x) => x.map((e) => e.dataset.testid));
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks.length);
  await page.click('[data-testid=library-open]');
  await page.waitForSelector('[data-testid="lib-sound-Glass Keys"]');
  const kept = await page.inputValue('[data-testid=library-search]');
  await page.fill('[data-testid=library-search]', '');
  await page.click('[data-testid=library-nav-kits]');
  const onlyKits = await page.$$eval('.lib-card, .lib-row', (x) => x.map((e) => e.dataset.testid));
  await page.click('[data-testid=library-nav-all]');
  ok('Search finds by name and is still there after a refresh; the side menu shows one section',
    searched.join() === 'lib-sound-Glass Keys' && kept === 'glass' && onlyKits.join() === 'lib-kit-Studio Kit', JSON.stringify({ searched, kept, onlyKits }));

  // ---- use them on the open project
  await page.click('[data-testid="lib-kit-use-Studio Kit"]');
  await page.waitForFunction(() => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name === 'Studio Kit');
  await page.click('[data-testid="lib-pattern-use-Four Floor"]');
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'drums'));
  await page.click('[data-testid="lib-sound-use-Glass Keys"]');
  await page.waitForFunction((id) => window.__432.getProject().tracks.find((x) => x.kind === 'synth').synth.preset === `custom:${id}`, ids.glass);
  await page.click('[data-testid="lib-sound-use-Crack"]');
  await page.waitForFunction((id) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads.some((p) => p.preset === `custom:${id}`), ids.crack);
  const used = await H(page, () => {
    const p = window.__432.getProject(), t = p.tracks.find((x) => x.kind === 'drums'), k = p.tracks.find((x) => x.kind === 'synth'), c = p.clips.find((x) => x.type === 'drums');
    return { gain: t.drums.pads[0].gain, kick: c.steps[0].join(''), snare: c.steps[1].join(''), cutoff: k.synth.cutoff, snareDecay: t.drums.pads[1].decay, snarePreset: t.drums.pads[1].preset };
  });
  ok('Use on drum track puts the kit on (with its edits), Load into clip makes a clip from the pattern, Use puts a Keys sound on the Keys track and a snare sound on the snare',
    used.gain === 1.3 && used.kick === '1000100010001000' && used.snare === '0000100000000.5000' && used.cutoff === 2222 && used.snareDecay === 0.11 && used.snarePreset === `custom:${ids.crack}`,
    JSON.stringify(used));

  // ---- previews
  const previewOk = async (sel, idle) => {
    await page.click(sel);
    const started = await page.waitForFunction((s) => document.querySelector(s)?.textContent.includes('■'), sel, { timeout: 8000 }).then(() => true, () => false);
    const ended = await page.waitForFunction(([s, idle]) => document.querySelector(s)?.textContent.includes(idle), [sel, idle], { timeout: 15000 }).then(() => true, () => false);
    return started && ended;
  };
  const pv = { kit: await previewOk('[data-testid="lib-kit-play-Studio Kit"]', '▶'), pat: await previewOk('[data-testid="lib-pattern-play-Four Floor"]', '▶'), keys: await previewOk('[data-testid="lib-sound-play-Glass Keys"]', '▶'), snare: await previewOk('[data-testid="lib-sound-play-Crack"]', '▶') };
  ok('▶ previews a kit, a pattern and each sound (plays, then the button comes back)', pv.kit && pv.pat && pv.keys && pv.snare, JSON.stringify(pv));

  // ---- rename, duplicate, delete
  answer = 'Studio Kit 2';
  await page.click('[data-testid="lib-kit-menu-Studio Kit"]'); await page.click('[data-testid="lib-kit-menu-Studio Kit-rename"]');
  await page.waitForSelector('[data-testid="lib-kit-Studio Kit 2"]');
  await page.click('[data-testid="lib-kit-menu-Studio Kit 2"]'); await page.click('[data-testid="lib-kit-menu-Studio Kit 2-duplicate"]');
  await page.waitForSelector('[data-testid="lib-kit-Studio Kit 2 copy"]');
  await page.click('[data-testid="lib-kit-menu-Studio Kit 2 copy"]'); await page.click('[data-testid="lib-kit-menu-Studio Kit 2 copy-delete"]');
  await page.waitForSelector('[data-testid="lib-kit-Studio Kit 2 copy"]', { state: 'detached' });
  answer = 'Glassy';
  await page.click('[data-testid="lib-sound-menu-Glass Keys"]'); await page.click('[data-testid="lib-sound-menu-Glass Keys-rename"]');
  await page.waitForSelector('[data-testid="lib-sound-Glassy"]');
  await page.click('[data-testid="lib-sound-menu-Crack"]'); await page.click('[data-testid="lib-sound-menu-Crack-delete"]');
  await page.waitForSelector('[data-testid="lib-sound-Crack"]', { state: 'detached' });
  const after = await H(page, () => ({ kit: window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.kit?.name, glass: window.__432cloud.customSounds.get().keys.find((s) => s.sound)?.sound.name }));
  ok('Rename (the track follows the new kit name), Duplicate and Delete work for kits; sounds rename and delete',
    after.kit === 'Studio Kit 2' && after.glass === 'Glassy', JSON.stringify(after));

  // ---- shortcuts don't edit the arrangement; Esc closes
  const clips0 = await H(page, () => { const c = window.__432.getProject().clips.find((x) => x.type === 'drums'); window.__432.ui.set({ selectedClipIds: [c.id] }); return window.__432.getProject().clips.length; });
  await page.click('.lib-main h3');
  await page.keyboard.press('Delete');
  await page.keyboard.press('KeyA');
  const clips1 = await H(page, () => window.__432.getProject().clips.length);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid=library-page]', { state: 'detached' });
  ok('On the Library page Delete and the keyboard piano do nothing to the project; Esc goes back to the arrangement',
    clips0 === clips1 && clips1 > 0 && !(await page.isVisible('[data-testid=library-page]')), JSON.stringify({ clips0, clips1 }));
  ok('No page errors during Stage 26', errors.length === 0, errors.slice(0, 3).join(' | '));
};
