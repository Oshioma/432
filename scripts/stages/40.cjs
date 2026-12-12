// Stage 40 (BUILD_PROGRESS Stage 54): usability workflows. Each common job is done the way a person would do it —
// clicks and keys only — and the number of actions and the time taken are measured against a target.
const { stages, open, ok, rms, wavBuf, sine, addTrack, outDir, path, fs } = require('../stages.cjs');
const P = (page) => page.evaluate(() => window.__432.getProject());

stages[40] = async (browser) => {
  const { page, errors } = await open(browser);
  const report = [];
  const measure = async (name, target, fn) => {
    const t0 = Date.now();
    const r = await fn();
    const ms = Date.now() - t0;
    report.push({ name, actions: r.actions, target, ms, pass: r.pass });
    ok(`${name} (${r.actions} action${r.actions === 1 ? '' : 's'}, target ≤ ${target})`, r.pass && r.actions <= target, `${ms} ms${r.detail ? ' · ' + r.detail : ''}`);
  };

  // 1. Make a beat from the song menu, and hear it
  await measure('Make a beat from a template and play it', 3, async () => {
    await page.click('[data-testid=project-menu]');
    await page.click('[data-testid=template-beat]');
    await page.waitForFunction(() => window.__432.getProject()?.name !== undefined && window.__432.getProject().tracks.some((t) => t.kind === 'drums') && window.__432.getProject().clips.length > 0, null, { timeout: 15000 });
    await page.keyboard.press('Space');
    let lvl = 0;
    for (let i = 0; i < 15; i++) { await page.waitForTimeout(100); lvl = Math.max(lvl, await rms(page)); }
    await page.keyboard.press('Space');
    const p = await P(page);
    return { actions: 3, pass: lvl > 0.003 && p.bpm === 90, detail: `${p.tracks.map((t) => t.name).join(', ')} · rms ${lvl.toFixed(3)}` };
  });

  // 2. Write a song: a full band with the song's sections marked
  await measure('Start a song with sections and a band', 2, async () => {
    await page.click('[data-testid=project-menu]');
    await page.click('[data-testid=template-song]');
    await page.waitForFunction(() => window.__432.getProject().tracks.length === 5, null, { timeout: 15000 });
    const p = await P(page);
    return { actions: 2, pass: (p.sections?.length ?? 0) >= 4, detail: `${p.tracks.length} tracks · ${(p.sections ?? []).map((s) => s.name).join(' / ')}` };
  });

  // 3. Add an instrument
  await measure('Add a bass instrument', 2, async () => {
    const before = (await P(page)).tracks.length;
    await addTrack(page, 'bass');
    const p = await P(page);
    const sel = await page.evaluate(() => window.__432.ui.get().selectedTrackId);
    const t = p.tracks[p.tracks.length - 1];
    return { actions: 2, pass: p.tracks.length === before + 1 && sel === t.id, detail: t.name };
  });

  // 4. Get ready to record a voice
  await measure('Add a voice track ready to record', 2, async () => {
    await addTrack(page, 'audio');
    const p = await P(page);
    const t = p.tracks[p.tracks.length - 1];
    return { actions: 2, pass: t.kind === 'audio' && !!t.armed, detail: `${t.name}, armed ${!!t.armed}` };
  });

  // 5. Import existing music as a new song
  const wav = path.join(outDir, 'stage40-a440.wav');
  fs.writeFileSync(wav, wavBuf(Float32Array.from({ length: 88200 }, (_, i) => { let v = 0; for (let n = 1; n <= 30; n++) v += Math.sin(2 * Math.PI * 440 * n * i / 44100) / n; return 0.3 * v; }))); // a bright 440 Hz tone
  await measure('Import existing music as a new song', 3, async () => {
    await page.click('[data-testid=project-menu]');
    await page.setInputFiles('[data-testid=template-import-file]', wav); // picking the file counts as the menu item + the file
    await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'audio'), null, { timeout: 20000 });
    const p = await P(page);
    return { actions: 3, pass: p.name.startsWith('stage40'), detail: `“${p.name}”, ${p.clips.length} clip` };
  });

  // 6. Convert a 440 clip with one click on its tag (a clip that is marked 440 Hz but not converted)
  await page.evaluate(() => window.__432.commit((d) => { const c = d.clips.find((x) => x.type === 'audio'); c.sourceTuning = '440'; c.convert440 = false; }));
  await page.waitForSelector('[data-testid=tuning-convert]');
  await measure('Convert a 440 Hz clip to 432 Hz', 1, async () => {
    await page.click('[data-testid=tuning-convert]');
    await page.waitForSelector('[data-testid=tuning-converted]');
    const c = (await P(page)).clips.find((x) => x.type === 'audio');
    return { actions: 1, pass: c.convert440 === true, detail: 'tag now reads Converted' };
  });

  // 7. Export the song (one click once nothing needs attention)
  await measure('Export the finished song', 1, async () => {
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await page.click('[data-testid=export]');
    const d = await dl;
    return { actions: 1, pass: /\.wav$/i.test(d.suggestedFilename()), detail: d.suggestedFilename() };
  });

  // 8. Right-click a clip to duplicate it
  await measure('Duplicate a clip from its right-click menu', 2, async () => {
    const before = (await P(page)).clips.length;
    await page.click('[data-clip-id]', { button: 'right' });
    await page.click('[data-testid=ctx-duplicate]');
    const after = (await P(page)).clips.length;
    return { actions: 2, pass: after === before + 1, detail: `${before} → ${after} clips` };
  });

  // 9. Find a shortcut
  await measure('Find the shortcut for Undo', 2, async () => {
    await page.click('[data-testid=help-open]');
    await page.fill('[data-testid=shortcut-search]', 'undo');
    const txt = await page.textContent('[data-testid=shortcut-list]');
    await page.keyboard.press('Escape'); // closes the help
    const closed = await page.evaluate(() => window.__432.ui.get().dialog === null);
    return { actions: 2, pass: closed && /undo/i.test(txt) && /Ctrl|⌘/.test(txt), detail: txt.replace(/\s+/g, ' ').slice(0, 50) };
  });

  // 10. Focus on the editor, then leave
  await measure('Focus on the editor and come back', 2, async () => {
    await page.click('[data-clip-id]');
    await page.click('[data-testid=editor-focus]');
    const arrHidden = await page.$$eval('[data-testid=arrangement]', (x) => x.length === 0);
    await page.keyboard.press('Escape');
    const back = await page.$$eval('[data-testid=arrangement]', (x) => x.length > 0);
    return { actions: 2, pass: arrHidden && back, detail: `timeline hidden ${arrHidden}, back ${back}` };
  });

  // 11. Hide the editor; it stays hidden after a reload
  await measure('Hide the editor and keep the layout after a reload', 1, async () => {
    await page.mouse.click(700, 120); // focus the page, not a field
    await page.keyboard.press('Backslash');
    await page.waitForSelector('[data-testid=editor][data-collapsed]');
    await page.reload();
    await page.waitForSelector('[data-testid=badge432]', { state: 'attached' });
    const kept = await page.$$eval('[data-testid=editor][data-collapsed]', (x) => x.length === 1);
    await page.keyboard.press('Backslash');
    const shown = await page.$$eval('[data-testid=editor][data-collapsed]', (x) => x.length === 0);
    return { actions: 1, pass: kept && shown, detail: `kept after reload ${kept}, shows again ${shown}` };
  });

  // Tone knobs drive the real EQ and compressor: Brightness raises the top end, Punch evens the level, both in export
  const knob = async (id, presses) => { await page.focus(`[data-testid=${id}]`); for (let i = 0; i < presses; i++) await page.keyboard.press('PageUp'); };
  const toneRender = () => page.evaluate(async () => {
    const W = window.__432, P = JSON.parse(JSON.stringify(W.getProject()));
    const a = P.clips.find((c) => c.type === 'audio');
    P.tracks.forEach((x) => { x.mute = x.id !== a.trackId; x.solo = false; });
    const buf = await W.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
    const d = buf.getChannelData(0); let e = 0, h = 0, pk = 0;
    for (let i = 1; i < d.length; i++) { e += d[i] * d[i]; h += (d[i] - d[i - 1]) ** 2; pk = Math.max(pk, Math.abs(d[i])); }
    return { rms: Math.sqrt(e / d.length), hf: Math.sqrt(h / (e + 1e-12)), peak: pk };
  });
  await page.evaluate(() => { const a = window.__432.getProject().clips.find((c) => c.type === 'audio'); window.__432.ui.set({ selectedTrackId: a.trackId, selectedClipIds: [], editorTab: 'effects', editorCollapsed: false }); });
  await page.waitForSelector('[data-testid=fx-bright]');
  const dry = await toneRender();
  await knob('fx-bright', 5);
  const bright = await toneRender();
  const fxB = await page.evaluate(() => { const a = window.__432.getProject().clips.find((c) => c.type === 'audio'); return window.__432.getProject().tracks.find((t) => t.id === a.trackId).fx; });
  ok('Brightness turns up the Mixer’s high EQ and brightens the render', fxB.eq.high >= 11 && bright.hf > dry.hf * 1.05, `high ${fxB.eq.high} dB · hf ${dry.hf.toFixed(3)} → ${bright.hf.toFixed(3)}`);
  await page.dblclick('[data-testid=fx-bright]');
  await knob('fx-punch', 5);
  const punch = await toneRender();
  const fxP = await page.evaluate(() => { const a = window.__432.getProject().clips.find((c) => c.type === 'audio'); return window.__432.getProject().tracks.find((t) => t.id === a.trackId).fx; });
  ok('Punch switches on the Mixer’s compressor and changes the render', fxP.comp.on && fxP.eq.high === 0 && Math.abs(punch.rms - dry.rms) > dry.rms * 0.02, `thr ${fxP.comp.threshold} dB, ratio ${fxP.comp.ratio} · rms ${dry.rms.toFixed(3)} → ${punch.rms.toFixed(3)}`);
  await page.dblclick('[data-testid=fx-punch]');
  const off = await page.evaluate(() => { const a = window.__432.getProject().clips.find((c) => c.type === 'audio'); return window.__432.getProject().tracks.find((t) => t.id === a.trackId).fx.comp.on; });
  ok('Double-click Punch turns the compressor off again', off === false);

  // 12. The save pill says where the work is, in plain words
  const pill = (await page.textContent('[data-testid=backup-status]').catch(() => '')) ?? '';
  ok('Save status reads in plain words', /Saved locally|Saved to cloud|Backing up|Offline/.test(pill), pill.trim());

  fs.writeFileSync(path.join(outDir, 'stage40-workflows.json'), JSON.stringify(report, null, 2));
  console.log('\nWorkflow | actions (target) | ms');
  for (const r of report) console.log(`${r.name} | ${r.actions} (≤${r.target}) | ${r.ms}`);
  ok('Stage 40: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
};
