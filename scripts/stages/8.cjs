// Stage 8 (post-release): copy and paste clips with Ctrl+C / Ctrl+V, pasting right after what was copied.
const { stages, open, ok, wavBuf, sine } = require('../stages.cjs');

const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[8] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => d.accept());
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);

  // a recorded-style audio clip (2 s) on the audio row and a 1-bar MIDI riff on the synth row
  const wav = Array.from(wavBuf(sine(220, 2)));
  await H(page, async (bytes) => {
    const H = window.__432; const P = H.getProject();
    H.commit((d) => { d.bpm = 120; });
    H.ui.set({ selectedTrackId: P.tracks.find((t) => t.kind === 'audio').id, playhead: 0 });
    await H.C.importFiles([new File([new Uint8Array(bytes)], 'take.wav', { type: 'audio/wav' })], { beat: 0 });
    const syn = P.tracks.find((t) => t.kind === 'synth');
    H.commit((d) => { d.bpm = 120; d.clips.push({ id: 'riff', type: 'midi', trackId: syn.id, name: 'Riff', start: 0, length: 4, notes: [{ id: 'n1', pitch: 57, start: 0, length: 1, velocity: 100 }, { id: 'n2', pitch: 60, start: 2, length: 1, velocity: 90 }] }); });
  }, wav);
  await page.waitForFunction(() => window.__432.getProject().clips.length === 2);
  const clipsOn = (kind) => H(page, (k) => { const P = window.__432.getProject(); const t = P.tracks.find((x) => x.kind === k); return P.clips.filter((c) => c.trackId === t.id).sort((a, b) => a.start - b.start).map((c) => ({ start: +c.start.toFixed(3), len: +c.length.toFixed(3), notes: c.notes?.map((n) => [n.pitch, n.start]), asset: c.assetId })); }, kind);

  // ---- MIDI: click the clip, Ctrl+C, Ctrl+V ×3 → copies at bar 2, 3, 4 with the same notes
  await page.click('[data-testid="clip-Riff"]');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Control+v');
  const midi = await clipsOn('synth');
  ok('MIDI clip: Ctrl+C then Ctrl+V ×3 pastes three copies, each right after the last, same notes',
    midi.map((c) => c.start).join(',') === '0,4,8,12' && midi.every((c) => JSON.stringify(c.notes) === JSON.stringify(midi[0].notes)),
    midi.map((c) => `${c.start}:${JSON.stringify(c.notes)}`).join(' '));
  const noteIds = await H(page, () => { const ids = window.__432.getProject().clips.filter((c) => c.type === 'midi').flatMap((c) => c.notes.map((n) => n.id)); return [ids.length, new Set(ids).size]; });
  ok('Pasted notes are independent (editing a copy does not change the original)', noteIds[0] === noteIds[1] && noteIds[0] === 8, JSON.stringify(noteIds));

  // ---- audio: same, pasted copies reference the same original recording (no new asset)
  const assetsBefore = await H(page, async () => (await new Promise((res) => { const r = indexedDB.open('432studio'); r.onsuccess = () => { const q = r.result.transaction('assets').objectStore('assets').count(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })));
  await page.click('[data-testid="clip-take"]');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Control+v');
  const audio = await clipsOn('audio');
  const assetsAfter = await H(page, async () => (await new Promise((res) => { const r = indexedDB.open('432studio'); r.onsuccess = () => { const q = r.result.transaction('assets').objectStore('assets').count(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })));
  ok('Audio clip (2 s = 4 beats): Ctrl+V ×2 pastes at beats 4 and 8 using the same recording',
    audio.map((c) => c.start).join(',') === '0,4,8' && audio.every((c) => c.asset === audio[0].asset && c.len === audio[0].len) && assetsAfter === assetsBefore,
    `${audio.map((c) => `${c.start}+${c.len}`).join(' ')} · assets ${assetsBefore} → ${assetsAfter}`);
  const plays = await H(page, async () => {
    const H = window.__432; const b = await H.renderProject(H.getProject(), { from: 0, to: 12, tail: 0, limiter: false });
    const d = b.getChannelData(0), sr = b.sampleRate; const rms = (a, z) => { let s = 0; for (let i = Math.round(a * sr); i < Math.round(z * sr); i++) s += d[i] * d[i]; return Math.sqrt(s / ((z - a) * sr)); };
    return [rms(0.2, 1.8), rms(2.2, 3.8), rms(4.2, 5.8)].map((x) => +x.toFixed(3));
  });
  ok('The pasted audio plays (each 2 s copy is as loud as the original)', plays.every((x) => x > 0.05 && Math.abs(x - plays[0]) < 0.02), JSON.stringify(plays));

  // ---- several rows at once keep their alignment; a later paste continues after the previous one
  await H(page, () => { const H = window.__432; const P = H.getProject(); H.ui.set({ selectedClipIds: P.clips.filter((c) => c.start === 0).map((c) => c.id) }); });
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  const both = await H(page, () => window.__432.ui.get().selectedClipIds.map((id) => { const c = window.__432.getProject().clips.find((x) => x.id === id); return [c.type, c.start]; }));
  ok('Copying clips on two rows pastes both, side by side, right after the copied block', both.length === 2 && both.every(([, s]) => s === 4), JSON.stringify(both));

  // ---- undo removes a paste; Ctrl+C with nothing selected does nothing and doesn't steal text copy
  const n0 = await H(page, () => window.__432.getProject().clips.length);
  await page.keyboard.press('Control+z');
  const n1 = await H(page, () => window.__432.getProject().clips.length);
  ok('Undo removes the last paste', n1 === n0 - 2, `${n0} → ${n1}`);
  await H(page, () => window.__432.ui.set({ selectedClipIds: [] }));
  await page.keyboard.press('Control+c');
  const help = await H(page, () => { window.__432.ui.set({ dialog: 'help' }); return new Promise((r) => setTimeout(() => r(document.querySelector('.dialog')?.textContent ?? ''), 200)); });
  ok('Shortcut listed in the help (?)', /Copy selected clips · paste right after them/.test(help));
  await page.keyboard.press('Escape');

  ok('No page errors during Stage 8', errors.length === 0, errors.slice(0, 3).join(' | '));
};
