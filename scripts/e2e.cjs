// End-to-end check of the core song workflow in headless Chromium (fake microphone).
// Usage: node scripts/e2e.cjs [url] [outdir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const url = process.argv[2] ?? 'http://localhost:4173';
const outDir = process.argv[3] ?? '.';
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

function sineWav(freq, sec, sr = 44100) {
  const n = Math.round(sec * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(0.5 * Math.sin(2 * Math.PI * freq * i / sr) * 32767), 44 + i * 2);
  return buf;
}
function parseWav(b) {
  const ch = b.readUInt16LE(22), sr = b.readUInt32LE(24), bits = b.readUInt16LE(34);
  let p = 12; while (b.toString('ascii', p, p + 4) !== 'data') p += 8 + b.readUInt32LE(p + 4);
  const len = b.readUInt32LE(p + 4), frames = len / (ch * bits / 8);
  let peak = 0; for (let i = p + 8; i < p + 8 + len; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i)));
  return { ch, sr, bits, seconds: frames / sr, peak: peak / 32768 };
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['microphone'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('[data-testid=badge432]');
  await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);

  // 1. demo opens and plays
  const demo = await page.evaluate(() => { const p = window.__432.getProject(); return { name: p.name, clips: p.clips.length, tracks: p.tracks.length }; });
  ok('Demo project opens', demo.clips >= 6, `${demo.name}: ${demo.tracks} tracks, ${demo.clips} clips`);
  await page.click('[data-testid=play]');
  await page.waitForTimeout(1800);
  const live = await page.evaluate(() => {
    const e = window.__432.engine; const b = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(b);
    let s = 0; for (const v of b) s += v * v; return { playing: e.playing, voices: e.activeVoiceCount(), rms: Math.sqrt(s / b.length), beat: e.currentBeat() };
  });
  ok('Demo plays (scheduled voices + audible output + moving playhead)', live.playing && live.voices > 0 && live.rms > 0.005 && live.beat > 1, JSON.stringify(live));
  await page.click('[data-testid=stop]');
  await page.waitForTimeout(300);
  const stopped = await page.evaluate(() => ({ playing: window.__432.engine.playing, voices: window.__432.engine.activeVoiceCount() }));
  ok('Stop cancels scheduled playback and releases voices', !stopped.playing && stopped.voices === 0, JSON.stringify(stopped));

  // 2. tuning reference in playback and export
  const ref = await page.evaluate(() => window.__432.verifyReference());
  ok('MIDI note 69 = 432 Hz in live playback', Math.abs(ref.playbackHz - 432) < 1, `${ref.playbackHz.toFixed(3)} Hz`);
  ok('MIDI note 69 = 432 Hz in export render', Math.abs(ref.exportHz - 432) < 0.5, `${ref.exportHz.toFixed(3)} Hz`);

  // 3. add a MIDI note in the piano roll
  await page.click('[data-testid="clip-Chords"]', { position: { x: 40, y: 30 } });
  await page.waitForSelector('[data-testid=piano-grid]');
  const before = await page.evaluate(() => window.__432.getProject().clips.find((c) => c.name === 'Chords').notes.length);
  const grid = await page.$('[data-testid=piano-grid] > div');
  const gb = await page.$eval('[data-testid=piano-grid]', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.click(gb.x + 30 + 72 * 0.5, gb.y + gb.h / 2 + 3);
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => window.__432.getProject().clips.find((c) => c.name === 'Chords').notes.length);
  ok('Add a MIDI note with the mouse in the piano roll', after === before + 1, `${before} → ${after} notes`);
  void grid;

  // 4. import a sample through the file picker (440 Hz tone) and via drag & drop
  const wavPath = path.join(outDir, 'tone-440.wav');
  fs.writeFileSync(wavPath, sineWav(440, 3));
  const input = await page.$('input[type=file][accept*="audio"]');
  await input.setInputFiles(wavPath);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.name === 'tone-440'), null, { timeout: 15000 });
  const imp = await page.evaluate(() => { const p = window.__432.getProject(); const c = p.clips.find((x) => x.name === 'tone-440'); return { len: c.length, sec: c.length * 60 / p.bpm, id: c.id }; });
  ok('Import audio via file picker', Math.abs(imp.sec - 3) < 0.01, `${imp.sec.toFixed(3)} s clip`);
  const dropped = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const f = new File([bytes], 'dropped-tone.wav', { type: 'audio/wav' });
    const dt = new DataTransfer(); dt.items.add(f);
    const lane = document.querySelector('[data-testid="lane-Pluck (audio)"]');
    const r = lane.getBoundingClientRect();
    lane.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 20 }));
    for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 100)); if (window.__432.getProject().clips.some((c) => c.name === 'dropped-tone')) return true; }
    return false;
  }, sineWav(330, 1).toString('base64'));
  ok('Import audio via drag and drop onto a track', dropped);

  // 5. trim the imported clip (drag its right edge in the timeline)
  const edge = await page.$(`[data-testid="clip-tone-440"] .edge.r`);
  const eb = await edge.boundingBox();
  await page.mouse.move(eb.x + 3, eb.y + eb.height / 2);
  await page.mouse.down();
  await page.mouse.move(eb.x - 30, eb.y + eb.height / 2, { steps: 5 });
  await page.mouse.up();
  const trimmed = await page.evaluate(() => { const p = window.__432.getProject(); return p.clips.find((c) => c.name === 'tone-440').length * 60 / p.bpm; });
  ok('Trim a clip by dragging its edge', trimmed < 2.95 && trimmed > 1, `${trimmed.toFixed(3)} s`);
  // split it at a point inside
  await page.evaluate((id) => { const p = window.__432.getProject(); const c = p.clips.find((x) => x.id === id); window.__432.ui.set({ selectedClipIds: [id], playhead: c.start + c.length / 2 }); }, imp.id);
  await page.keyboard.press('Control+e');
  const parts = await page.evaluate(() => window.__432.getProject().clips.filter((c) => c.name === 'tone-440').length);
  ok('Split a clip at the playhead', parts === 2, `${parts} parts`);

  // 6. label as 440 and apply one-click conversion
  await page.click('[data-testid="clip-tone-440"]', { position: { x: 10, y: 30 } });
  await page.selectOption('[data-testid=source-tuning]', '440');
  await page.click('[data-testid=convert-440]');
  const conv = await page.evaluate(async () => {
    const p = window.__432.getProject();
    const c = p.clips.find((x) => x.name === 'tone-440' && x.convert440);
    const { getProcessed, getDecoded } = window.__432assets;
    const orig = await getDecoded(c.assetId);
    const proc = await getProcessed(c.assetId, -31.76665363342928);
    const { yin } = window.__432dsp;
    const mid = Math.floor(proc.length / 2);
    return { origLen: orig.length, procLen: proc.length, hz: yin(proc.getChannelData(0).subarray(mid, mid + 4096), proc.sampleRate).freq, origHz: yin(orig.getChannelData(0).subarray(mid, mid + 4096), orig.sampleRate).freq };
  });
  ok('440 → 432 conversion keeps duration (sample-exact)', conv.origLen === conv.procLen, `${conv.origLen} vs ${conv.procLen} samples`);
  ok('440 → 432 conversion lands on 432 Hz; original kept', Math.abs(conv.hz - 432) < 1 && Math.abs(conv.origHz - 440) < 1, `processed ${conv.hz.toFixed(2)} Hz, original ${conv.origHz.toFixed(2)} Hz`);
  await page.click('[data-testid=undo-convert]');
  const reverted = await page.evaluate(() => !window.__432.getProject().clips.find((x) => x.name === 'tone-440' && x.id).convert440);
  ok('Conversion can be reverted to the original', reverted);
  await page.click('[data-testid=convert-440]');

  // 7. record from the (fake) microphone onto an armed audio track
  await page.evaluate(() => window.__432.ui.set({ playhead: 8 }));
  await page.click('[data-testid="arm-Pluck (audio)"]');
  await page.click('[data-testid=record]');
  await page.waitForTimeout(2500);
  await page.click('[data-testid=record]');
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.recorded), null, { timeout: 10000 }).catch(() => {});
  const take = await page.evaluate(() => { const p = window.__432.getProject(); const c = p.clips.find((x) => x.recorded); return c ? { start: c.start, sec: c.length * 60 / p.bpm, track: p.tracks.find((t) => t.id === c.trackId).name } : null; });
  ok('Record microphone onto the armed track at the playhead', !!take && Math.abs(take.start - 8) < 0.5 && take.sec > 1.5, JSON.stringify(take));

  // 8. undo / redo
  const n0 = await page.evaluate(() => window.__432.getProject().clips.length);
  await page.keyboard.press('Control+z');
  const n1 = await page.evaluate(() => window.__432.getProject().clips.length);
  await page.keyboard.press('Control+Shift+z');
  const n2 = await page.evaluate(() => window.__432.getProject().clips.length);
  ok('Undo and redo', n1 === n0 - 1 && n2 === n0, `${n0} → ${n1} → ${n2}`);

  // 9. save + reload restores the project
  const snap = await page.evaluate(async () => { await window.__432.saveNow(); const p = window.__432.getProject(); return { id: p.id, clips: p.clips.length, notes: p.clips.find((c) => c.name === 'Chords').notes.length }; });
  await page.reload();
  await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  const restored = await page.evaluate(() => { const p = window.__432.getProject(); return { id: p.id, clips: p.clips.length, notes: p.clips.find((c) => c.name === 'Chords').notes.length, rec: p.clips.some((c) => c.recorded), conv: p.clips.some((c) => c.convert440 && c.name === 'tone-440') }; });
  ok('Reload restores the project from IndexedDB', restored.id === snap.id && restored.clips === snap.clips && restored.notes === snap.notes && restored.rec && restored.conv, JSON.stringify(restored));
  const takePlays = await page.evaluate(async () => { const p = window.__432.getProject(); const c = p.clips.find((x) => x.recorded); const b = await window.__432.getDecoded(c.assetId); let pk = 0; const d = b.getChannelData(0); for (let i = 0; i < d.length; i += 7) pk = Math.max(pk, Math.abs(d[i])); return pk; });
  ok('Recorded take audio survives reload and is non-silent', takePlays > 0.01, `peak ${takePlays.toFixed(3)}`);

  // 10. export WAV (the pre-export tuning check opens first if anything is not confirmed at 432 Hz — confirm it)
  await page.click('[data-testid=export]');
  const checkShown = await page.waitForSelector('[data-testid=tuning-check]', { timeout: 3000 }).then(() => true).catch(() => false);
  if (checkShown) await page.click('[data-testid=fix-all]');
  ok('Export WAV: tuning check shown for the unconfirmed recording, then cleared', checkShown && (await page.$('[data-testid=tuning-check-ok]')) !== null);
  await page.keyboard.press('Escape');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-testid=export]')]);
  const wavOut = path.join(outDir, await dl.suggestedFilename());
  await dl.saveAs(wavOut);
  const w = parseWav(fs.readFileSync(wavOut));
  const expected = await page.evaluate(() => { const p = window.__432.getProject(); return window.__432.beatsToSec(window.__432.projectEndBeat(p), p.bpm) + 2; });
  ok('Export a playable stereo WAV', w.ch === 2 && w.sr === 44100 && w.bits === 16 && Math.abs(w.seconds - expected) < 0.05 && w.peak > 0.05, `${path.basename(wavOut)}: ${w.seconds.toFixed(2)} s, ${w.ch} ch, ${w.sr} Hz, peak ${w.peak.toFixed(2)}`);

  // 11. downloadable backup
  await page.click('[data-testid=project-menu]');
  const [bk] = await Promise.all([page.waitForEvent('download'), page.click('text=Download project backup (.zip)')]);
  const bkPath = path.join(outDir, await bk.suggestedFilename());
  await bk.saveAs(bkPath);
  ok('Download project backup with audio', fs.statSync(bkPath).size > 100000, `${path.basename(bkPath)} ${(fs.statSync(bkPath).size / 1048576).toFixed(2)} MB`);

  await page.screenshot({ path: path.join(outDir, 'e2e-final.png') });
  ok('No uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  fs.writeFileSync(path.join(outDir, 'e2e-results.json'), JSON.stringify(results, null, 1));
  await browser.close();
  process.exit(results.every((r) => r.pass) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
