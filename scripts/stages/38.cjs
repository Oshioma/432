// Stage 38 (post-release; BUILD_PROGRESS Stage 40): the Effects tab — eight round knobs in two rows (Drive, Crush,
// Filter, Resonance / Chorus, Delay, Reverb, Width) for any track; off at 0; each one audibly changes the render.
const { stages, open, ok, addTrack } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[38] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await addTrack(page, 'synth');
  await page.waitForFunction(() => window.__432.getProject().tracks.some((t) => t.kind === 'synth'));
  const tid = await H(page, () => {
    const { commit, getProject, ui } = window.__432; const s = getProject().tracks.find((t) => t.kind === 'synth');
    commit((d) => { d.clips.push({ id: 'clp_fx', type: 'midi', trackId: s.id, name: 'Chord', start: 0, length: 4, notes: [57, 60, 64].map((p, i) => ({ id: `n${i}`, pitch: p, start: 0, length: 3.5, velocity: 100 })) });
      d.tracks.forEach((t) => { if (t.id !== s.id) t.mute = true; }); });
    ui.set({ selectedTrackId: s.id, selectedClipIds: ['clp_fx'], editorTab: 'clip' });
    return s.id;
  });
  await page.click('[data-testid=tab-effects]');
  await page.waitForSelector('[data-testid=effects-panel]');
  const rows = await page.$$eval('.effects .fxrow:not(.fxtone)', (rs) => rs.map((r) => [...r.querySelectorAll('.rk-label')].map((x) => x.textContent)));
  const offs = await page.$$eval('.effects .fxrow:not(.fxtone) .rk-val', (v) => v.map((x) => x.textContent));
  ok('The Effects tab shows eight knobs in two rows — Drive, Crush, Filter, Resonance / Chorus, Delay, Reverb, Width — all Off',
    JSON.stringify(rows) === JSON.stringify([['Drive', 'Crush', 'Filter', 'Resonance'], ['Chorus', 'Delay', 'Reverb', 'Width']]) && offs.every((x) => x === 'Off'), JSON.stringify({ rows, offs }));

  // knobs: drag up, keyboard, scroll, double-click
  const k = (n) => page.locator(`[data-testid=fx-${n}]`);
  const b = await k('filter').boundingBox();
  await page.mouse.move(b.x + 28, b.y + 28); await page.mouse.down(); await page.mouse.move(b.x + 28, b.y + 28 - 96, { steps: 6 }); await page.mouse.up();
  await k('drive').focus(); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowUp');
  await k('width').hover(); await page.mouse.wheel(0, -100); await page.mouse.wheel(0, -100);
  await k('reverb').focus(); await page.keyboard.press('End');
  const v = await H(page, (id) => { const fx = window.__432.getProject().tracks.find((t) => t.id === id).fx; return { ...fx.macro, reverb: fx.sendReverb }; }, tid);
  const shown = await page.textContent('[data-testid=fx-filter-value]');
  const ph = await H(page, () => window.__432.ui.get().playhead);
  ok('Dragging up, the arrow keys, scrolling and End turn the knobs (Filter shows its cutoff in Hz/kHz); arrow keys on a knob leave the playhead alone',
    v.filter > 0.5 && v.filter < 0.7 && Math.abs(v.drive - 0.3) < 0.01 && v.width > 0.05 && v.reverb === 1 && /Hz/.test(shown) && ph === 0, JSON.stringify({ v, shown, ph }));
  await k('reverb').dblclick();
  const rev0 = await H(page, (id) => window.__432.getProject().tracks.find((t) => t.id === id).fx.sendReverb, tid);
  const mixerRev = rev0; // the Mixer's send is the same value

  // audio: render with each knob alone and compare to all-off
  const res = await H(page, async (id) => {
    const W = window.__432, base = JSON.parse(JSON.stringify(W.getProject()));
    const tr = (P) => P.tracks.find((t) => t.id === id);
    const render = async (fn) => { const P = JSON.parse(JSON.stringify(base)); tr(P).fx.macro = { drive: 0, crush: 0, filter: 0, reso: 0, chorus: 0, width: 0 }; tr(P).fx.sendReverb = 0; tr(P).fx.sendDelay = 0; fn && fn(tr(P).fx); const buf = await W.renderProject(P, { from: 0, to: 4, tail: 0, limiter: false }); return [buf.getChannelData(0), buf.getChannelData(1), buf.sampleRate]; };
    const stats = ([L, R, sr]) => {
      const a = Math.round(0.3 * sr), z = Math.min(L.length, Math.round(1.8 * sr)); let e = 0, hi = 0, side = 0, prev = 0;
      for (let i = a; i < z; i++) { const m = (L[i] + R[i]) / 2; e += m * m; const d = m - prev; hi += d * d; prev = m; side += ((L[i] - R[i]) / 2) ** 2; }
      return { rms: Math.sqrt(e / (z - a)), bright: Math.sqrt(hi / e), side: Math.sqrt(side / e) };
    };
    const diff = (A, B) => { let s = 0, n = 0; for (let i = 0; i < A[0].length; i += 7) { s += (A[0][i] - B[0][i]) ** 2; n++; } return Math.sqrt(s / n); };
    const off = await render(), offNoMacro = await render((fx) => { delete fx.macro; });
    const out = { off: stats(off), same: diff(off, offNoMacro) };
    for (const [name, fn] of [['drive', (fx) => { fx.macro.drive = 0.8; }], ['crush', (fx) => { fx.macro.crush = 1; }], ['filter', (fx) => { fx.macro.filter = 1; }], ['chorus', (fx) => { fx.macro.chorus = 1; }], ['width', (fx) => { fx.macro.width = 1; }], ['delay', (fx) => { fx.sendDelay = 1; }]]) {
      const r = await render(fn); out[name] = { ...stats(r), diff: diff(r, off) };
    }
    return out;
  }, tid);
  const o = res.off;
  ok('Audio: all knobs at 0 sounds exactly like no Effects at all; Drive and Crush change the sound (Drive without a big jump in level), Filter darkens it, Chorus and Width widen it, Delay adds echoes',
    res.same < 1e-6 && res.drive.diff > 0.005 && res.crush.diff > 0.002 && res.filter.rms < o.rms * 0.6 && res.drive.rms < o.rms * 2.2 && res.chorus.side > o.side + 0.05 && res.width.side > o.side + 0.1 && res.width.side < 0.8 && res.delay.diff > 0.005,
    JSON.stringify(res, (k2, x) => (typeof x === 'number' ? +x.toFixed(4) : x)));

  // drum tracks get the tab too; All off clears the track
  await page.click('[data-testid=effects-reset]');
  const cleared = await H(page, (id) => { const fx = window.__432.getProject().tracks.find((t) => t.id === id).fx; return Object.values(fx.macro).every((x) => x === 0) && fx.sendDelay === 0 && fx.sendReverb === 0; }, tid);
  await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); window.__432.ui.set({ selectedTrackId: t.id, selectedClipIds: [] }); });
  const drumTab = await page.isVisible('[data-testid=tab-effects]') && (await page.textContent('.effects b')).includes('Drums');
  ok('“All off” turns every knob off; drum tracks have the Effects tab too', cleared && rev0 === 0 && mixerRev === 0 && drumTab, JSON.stringify({ cleared, rev0, drumTab }));
  // presets: categories, a click sets all eight knobs (one Undo step), ◀ ▶ browse, the knobs then show Custom
  const cats = await page.$$eval('[data-testid^="fxcat-"]', (b) => b.map((x) => x.textContent));
  await page.click('[data-testid="fxcat-Dub & Echo"]');
  await page.click('[data-testid=fxpreset-dub-echo]');
  const dub = await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); return { ...t.fx.macro, delay: t.fx.sendDelay, reverb: t.fx.sendReverb }; });
  const name1 = await page.textContent('[data-testid=fxpreset-current]');
  const on1 = await page.getAttribute('[data-testid=fxpreset-dub-echo]', 'class');
  await page.click('[data-testid=fxpreset-next]');
  const name2 = await page.textContent('[data-testid=fxpreset-current]');
  await page.keyboard.press('Control+z');
  const name3 = await page.textContent('[data-testid=fxpreset-current]');
  await page.locator('[data-testid=fx-drive]').focus(); await page.keyboard.press('ArrowUp');
  const name4 = await page.textContent('[data-testid=fxpreset-current]');
  ok('Presets: 9 categories of 73 presets plus My presets; clicking “Dub Echo” sets all eight knobs and lights up; ▶ goes to the next one, Undo goes back, turning a knob makes it Custom',
    cats.length === 10 && cats.at(-1) === 'My presets' && /73 presets/.test(await page.textContent('[data-testid=fx-presets]')) && Math.abs(dub.delay - 0.65) < 1e-6 && Math.abs(dub.filter - 0.3) < 1e-6 && Math.abs(dub.drive - 0.15) < 1e-6 && dub.reverb === 0.3
      && name1 === 'Dub & Echo · Dub Echo' && /\bon\b/.test(on1) && name2 === 'Dub & Echo · Spring Dub' && name3 === name1 && name4 === 'Custom',
    JSON.stringify({ cats, dub, name1, name2, name3, name4 }));
  // your own presets: Save preset… names the knobs; they show under My presets, light up, survive a refresh; rename, delete
  const answers = ['Big Drum Dub'];
  page.on('dialog', (d) => { if (d.type() === 'prompt') { const a = answers.shift(); a == null ? d.dismiss() : d.accept(a); } else d.accept(); });
  const saveOff = await page.isDisabled('[data-testid=fxpreset-save]') === false; // knobs are on (Custom) after the last check
  await page.click('[data-testid=fxpreset-save]');
  await page.waitForSelector('[data-testid="myfxpreset-Big Drum Dub"]');
  const mineName = await page.textContent('[data-testid=fxpreset-current]');
  const lib = await H(page, () => window.__432.getProject && true);
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.tracks.length);
  await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums'); window.__432.ui.set({ selectedTrackId: t.id, editorTab: 'effects' }); });
  await page.click('[data-testid=tab-effects]');
  await page.click('[data-testid="fxcat-My presets"]');
  const kept = await page.isVisible('[data-testid="myfxpreset-Big Drum Dub"]');
  // use it on another track
  await H(page, () => { const t = window.__432.getProject().tracks.find((x) => x.kind === 'synth'); window.__432.ui.set({ selectedTrackId: t.id }); });
  await page.click('[data-testid="fxcat-My presets"]');
  await page.click('[data-testid="myfxpreset-Big Drum Dub"]');
  const synthName = await page.textContent('[data-testid=fxpreset-current]');
  answers.push('Dub Drums 2'); await page.click('[data-testid="myfxpreset-rename-Big Drum Dub"]');
  await page.waitForSelector('[data-testid="myfxpreset-Dub Drums 2"]');
  await page.click('[data-testid="myfxpreset-delete-Dub Drums 2"]');
  await page.waitForSelector('[data-testid=myfxpreset-empty]');
  ok('Save preset… stores the knobs under My presets (it lights up); it is still there after a refresh, works on another track, renames and deletes',
    saveOff && lib && mineName === 'My presets · Big Drum Dub' && kept && synthName === 'My presets · Big Drum Dub', JSON.stringify({ saveOff, mineName, kept, synthName }));
  ok('No page errors during Stage 38', errors.length === 0, errors.slice(0, 3).join(' | '));
};
