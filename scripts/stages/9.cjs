// Stage 9 (post-release): kick sound list — single click previews (heard, not saved), double click keeps it.
const { stages, open, ok } = require('../stages.cjs');

const H = (page, fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

stages[9] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(d.defaultValue()) : d.accept()));
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
  await page.waitForSelector('[data-testid=pad-sounds]');

  const kickPad = () => H(page, () => { const p = window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0]; return { preset: p.preset ?? null, voice: p.voice, root: p.rootNote, shape: p.shape ?? null }; });
  // level of the live engine output 0.45 s after a pad hit (long kicks still sound, short ones have died)
  const tailAfterHit = () => H(page, async () => {
    const e = window.__432.engine; const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums');
    await e.noteOn(t.id, 0, 0.9);
    await new Promise((r) => setTimeout(r, 450));
    const b = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(b);
    let s = 0; for (const x of b) s += x * x; return Math.sqrt(s / b.length);
  });
  // kick body pitch in the offline (export) render of the SAVED project
  const exportedKickHz = () => H(page, async () => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'drums'); const steps = t.drums.pads.map(() => Array(16).fill(0)); steps[0][0] = 1;
    P.clips = [{ id: 'k', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'k', steps, patternOffset: 0 }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; }); P.loop.enabled = false;
    const b = await H.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
    const d = b.getChannelData(0), sr = b.sampleRate, s0 = Math.round(0.16 * sr), n = Math.round(0.12 * sr);
    const x = d.subarray(s0, s0 + n + Math.ceil(sr / 25)); let best = 0, bestR = -1; const r = [];
    for (let lag = Math.floor(sr / 250); lag <= Math.ceil(sr / 25); lag++) { let a = 0, e1 = 0, e2 = 0; for (let k = 0; k < n; k++) { a += x[k] * x[k + lag]; e1 += x[k] * x[k]; e2 += x[k + lag] * x[k + lag]; } r[lag] = a / Math.sqrt(e1 * e2 + 1e-12); if (r[lag] > bestR) { bestR = r[lag]; best = lag; } }
    for (let lag = Math.floor(sr / 250); lag < best; lag++) if (r[lag] >= 0.97 * bestR && r[lag] >= (r[lag - 1] ?? -1) && r[lag] >= (r[lag + 1] ?? -1)) { best = lag; break; }
    return sr / best;
  });

  const chips = await page.$$eval('[data-testid=pad-sounds] .soundcats .chip', (b) => b.map((x) => x.textContent.replace('✓', '').trim()));
  const cats = {};
  for (const c of chips.slice(0, -1)) {
    await page.click(`[data-testid="kickcat-${c}"]`);
    cats[c] = await page.$$eval('[data-testid=pad-sounds] .soundpad .sname', (b) => b.map((x) => x.textContent.trim()));
  }
  await page.click('[data-testid="kickcat-Classic"]');
  const keptName = await page.textContent('[data-testid=pad-sounds] .soundpad.kept .sname');
  const inUse = await page.textContent('[data-testid=pad-sounds]');
  const names = Object.values(cats).flat();
  ok('Kick shows 8 category chips + Custom, 9 kicks in each, the one in use marked',
    chips.join(',') === 'Classic,808,Techno,House,Hip Hop,Synthwave,Drum & Bass,Latin,Retro,Reggae,Recorded,Lo-fi,Custom' && Object.values(cats).every((l) => l.length === 9) && new Set(names).size === 108 && keptName === 'Classic' && /In use: Classic/.test(inUse),
    chips.join(' · ') + ' · ' + Object.entries(cats).map(([c, l]) => `${c}: ${l.length}`).join(', ') + ' · kept: ' + keptName);
  const catOf = (n) => Object.keys(cats).find((c) => cats[c].includes(n));
  const show = (n) => page.click(`[data-testid="kickcat-${catOf(n)}"]`);

  // ---- single click = preview: heard (live engine), but the song is unchanged
  await show('Sub'); await page.click('[data-testid="sound-Sub"]');
  await sleep(150);
  const subTail = await tailAfterHit();
  const afterSubClick = await kickPad();
  const label = await page.textContent('[data-testid=sound-previewing]');
  await page.click('[data-testid="kickcat-Classic"]'); // switching chips keeps the preview going until another sound is clicked
  await page.click('[data-testid="sound-Tight"]');
  await sleep(150);
  const tightTail = await tailAfterHit();
  ok('Single click previews: you hear the new kick (Sub still ringing at 0.45 s, Tight already gone)', subTail > 4 * tightTail && subTail > 0.01, `Sub ${subTail.toFixed(4)} vs Tight ${tightTail.toFixed(4)}`);
  ok('…but nothing is saved: the song still has the Classic kick and the label says how to keep it', afterSubClick.preset === null && afterSubClick.shape === null && /Previewing “Sub” — double-click it to keep/.test(label), `${JSON.stringify(afterSubClick)} · ${label.trim()}`);
  const undoBefore = await H(page, () => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].rootNote);

  // ---- Escape cancels, back to the kept sound
  await page.keyboard.press('Escape');
  await sleep(100);
  const afterEsc = await H(page, () => ({ preview: window.__432.engine.padPreview, label: document.querySelector('[data-testid=pad-sounds]').textContent }));
  ok('Esc cancels the preview — the kept kick plays again', afterEsc.preview === null && /In use: Classic/.test(afterEsc.label));

  // ---- double click = keep: saved, heard in the export, undoable, still on the 432 grid
  await show('Punchy'); await page.dblclick('[data-testid="sound-Punchy"]');
  await sleep(150);
  const kept = await kickPad();
  const keptHz = await exportedKickHz();
  const badge = await H(page, () => ({ kit: !!document.querySelector('[data-testid=kit-432]'), toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ') }));
  ok('Double click keeps it: saved as “Punchy” (A1), exported at 54 Hz, kit still “All beats at 432”',
    kept.preset === 'Punchy' && kept.root === 33 && kept.shape?.drive === 0.3 && Math.abs(keptHz - 54) < 1.2 && badge.kit && /Kick is now “Punchy”/.test(badge.toast),
    `${JSON.stringify(kept)} · export ${keptHz.toFixed(2)} Hz (A1 on 432 = 54.00) · ${badge.toast}`);
  await page.keyboard.press('Control+z');
  const undone = await kickPad();
  ok('Ctrl+Z goes back to the previous kick (one undo step for the choice, none for previews)', undone.preset === null && undone.root === undoBefore, JSON.stringify(undone));

  // ---- every sound in the list: keep it, export, measure its body pitch against its 432 note
  const noteHz = (m) => 432 * Math.pow(2, (m - 69) / 12);
  const rows = [];
  for (const n of names.filter((x) => !cats.Recorded.includes(x) && !cats['Lo-fi'].includes(x))) { // recorded and Lo-fi kicks: stages 15 and 19
    await show(n);
    await page.dblclick(`[data-testid="sound-${n}"]`);
    await sleep(60);
    const k = await kickPad();
    const hz = await exportedKickHz();
    const want = noteHz(k.root);
    rows.push({ n, ok: k.preset === n && Math.abs(1200 * Math.log2(hz / want)) < 35, txt: `${n} ${hz.toFixed(1)}/${want.toFixed(1)}` });
  }
  const bad = rows.filter((r) => !r.ok);
  ok('All 90 built-in kicks can be kept, export audibly, and sit on their 432 note (±35 ¢ measured)', bad.length === 0, (bad.length ? 'BAD ' + bad.map((r) => r.txt).join(', ') + ' · ' : '') + rows.map((r) => r.txt).join(', '));
  await H(page, () => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[0]; Object.assign(p, { voice: 'kick', rootNote: 31, decay: 0.45, gain: 0.8, preset: undefined }); delete p.shape; delete p.preset; }));

  // ---- Custom: save your own tweaked kick, it survives a refresh, can be kept like any other, and removed
  await H(page, () => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[0]; p.rootNote = 33; p.decay = 0.7; p.gain = 0.6; }));
  await page.click('[data-testid="kickcat-Custom"]');
  const emptySlots = await page.$$eval('[data-testid^=custom-save-]', (b) => b.length);
  await page.click('[data-testid="custom-save-0"]');
  await page.waitForSelector('[data-testid="sound-My Classic"]');
  await page.reload();
  await page.waitForFunction(() => window.__432?.getProject());
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
  await page.waitForSelector('[data-testid=pad-sounds]');
  await page.click('[data-testid="kickcat-Custom"]');
  const survived = await page.locator('[data-testid="sound-My Classic"]').count();
  ok('Custom (unlimited) offers one “Save here”; it stores your tweaked kick, and it is still there after a refresh', emptySlots === 1 && survived === 1, `empty slots ${emptySlots} · after reload ${survived}`);
  await page.click('[data-testid="kickcat-Techno"]'); await page.dblclick('[data-testid="sound-Gabber"]');
  await page.click('[data-testid="kickcat-Custom"]'); await page.dblclick('[data-testid="sound-My Classic"]');
  await sleep(100);
  const mine = await H(page, () => { const p = window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0]; return { preset: p.preset, root: p.rootNote, decay: p.decay, gain: p.gain, shape: p.shape ?? null }; });
  const mineHz = await exportedKickHz();
  const customChipTick = await page.$eval('[data-testid="kickcat-Custom"]', (b) => b.classList.contains('hasKept'));
  ok('Double-clicking your saved kick brings back exactly its settings (A1, decay 0.7, level 0.6) and exports at 54 Hz',
    /^custom:/.test(mine.preset) && mine.root === 33 && mine.decay === 0.7 && mine.gain === 0.6 && mine.shape === null && Math.abs(mineHz - 54) < 1.2 && customChipTick,
    `${JSON.stringify(mine)} · export ${mineHz.toFixed(2)} Hz`);
  await page.click('[data-testid="remove-My Classic"]');
  await page.waitForSelector('[data-testid="custom-save-0"]');
  const afterRemove = await H(page, async () => ({ pad: window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].decay, stored: (await window.__432.idb.kvGet('customSounds:v2')).kick.filter((x) => x.sound).length, label: document.querySelector('[data-testid=pad-sounds]').textContent }));
  ok('× removes it from Custom (after a confirm); the pad using it keeps its sound', afterRemove.stored === 0 && afterRemove.pad === 0.7 && /In use: your saved kick/.test(afterRemove.label), JSON.stringify({ ...afterRemove, label: undefined }));
  await H(page, () => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[0]; Object.assign(p, { voice: 'kick', rootNote: 31, decay: 0.45, gain: 0.8 }); delete p.shape; delete p.preset; }));

  await show('Boom');
  // ---- a preview is dropped when you move to another pad; previews never reach an export
  await page.click('[data-testid="sound-Boom"]');
  const exportWhilePreviewing = await exportedKickHz();
  await page.getByRole('button', { name: /^Snare/ }).first().click().catch(() => {});
  await H(page, () => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('Snare') && !x.closest('.soundpads')); b?.click(); });
  await sleep(150);
  const afterSwitch = await H(page, () => ({ preview: window.__432.engine.padPreview, kick: window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0].preset ?? null }));
  ok('Export ignores an unconfirmed preview; switching pads drops it', Math.abs(exportWhilePreviewing - 48.11) < 0.8 && afterSwitch.preview === null && afterSwitch.kick === null,
    `export during Boom preview ${exportWhilePreviewing.toFixed(2)} Hz (kept Classic = 48.11) · ${JSON.stringify(afterSwitch)}`);
  await page.screenshot({ path: require('path').join(require('../stages.cjs').outDir, 'stage9-kick-sounds.png') });

  ok('No page errors during Stage 9', errors.length === 0, errors.slice(0, 3).join(' | '));
};
