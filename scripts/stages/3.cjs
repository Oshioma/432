// Stage 3 checkpoint: recording controls, loop takes + comp, tuning view, 440 conversion, region cents, correction.
const { stages, open, ok, wavBuf, sine, outDir, path, fs } = require('../stages.cjs');

const SR = 44100;
const pick = (page, text, file) => page.locator(`button:has-text("${text}") + input[type=file]`).first().setInputFiles(file);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A "sung" line: 3 notes, each +20 ¢ sharp of the 432 grid, with ±12 ¢ 5 Hz vibrato. */
function vocalLine() {
  const notes = [57, 60, 64], dur = 0.7, x = new Float32Array(Math.round(notes.length * dur * SR));
  let ph = 0;
  notes.forEach((n, k) => {
    for (let i = 0; i < dur * SR; i++) {
      const t = i / SR, c = 20 + 12 * Math.sin(2 * Math.PI * 5 * t);
      const f = 432 * Math.pow(2, (n - 69) / 12) * Math.pow(2, c / 1200);
      ph += (2 * Math.PI * f) / SR;
      const env = Math.min(1, i / 400, (dur * SR - i) / 400);
      x[Math.round(k * dur * SR) + i] = 0.5 * env * Math.sin(ph);
    }
  });
  return x;
}

stages[3] = async (browser) => {
  const toneFile = path.join(outDir, 'test-tone-440.wav');
  fs.writeFileSync(toneFile, wavBuf(sine(440, 3)));
  const vocalFile = path.join(outDir, 'vocal-sharp.wav');
  fs.writeFileSync(vocalFile, wavBuf(vocalLine()));
  const chordFile = path.join(outDir, 'chord.wav');
  const a = sine(432 * Math.pow(2, -9 / 12), 2), b = sine(432 * Math.pow(2, -5 / 12), 2), c = sine(432 * Math.pow(2, -2 / 12), 2);
  fs.writeFileSync(chordFile, wavBuf(a.map((v, i) => (v + b[i] + c[i]) / 3)));

  // ---- denied microphone permission
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
    const page = await ctx.newPage();
    await page.goto(process.argv[3] ?? 'http://localhost:4173');
    await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
    await page.evaluate(() => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'audio'); H.commit((d) => { d.tracks.forEach((x) => { x.armed = x.id === t.id; }); }); });
    await page.click('[data-testid=record]');
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ rec: window.__432.ui.get().recording, toast: [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ') }));
    ok('Denied microphone permission: clear message, nothing stuck recording', !r.rec && /permission was denied/i.test(r.toast), r.toast.slice(0, 90));
    await ctx.close();
  }

  const { page, errors } = await open(browser);
  // a clean project at 120 BPM for timing maths
  await page.evaluate(async () => {
    const H = window.__432;
    H.C.stopTransport();
    H.commit((d) => { d.bpm = 120; d.loop = { enabled: true, start: 0, end: 4 }; d.tracks.forEach((t) => { t.armed = t.kind === 'audio' && t.name === 'Pluck'; t.mute = t.kind !== 'audio' || t.name !== 'Pluck'; }); d.clips = d.clips.filter((c) => c.type !== 'audio' || !c.recorded); });
    const t = H.getProject().tracks.find((x) => x.armed);
    if (!t) H.commit((d) => { const a = d.tracks.find((x) => x.kind === 'audio'); a.armed = true; a.mute = false; });
    H.ui.set({ playhead: 0 });
  });

  // ---- recording dialog: inputs, count-in, monitoring, offset
  await page.click('[data-testid=rec-settings]');
  await page.click('[data-testid=rec-test]');
  await page.waitForTimeout(600);
  const dlg = await page.evaluate(() => ({ inputs: [...document.querySelectorAll('[data-testid=rec-input] option')].map((o) => o.textContent), meter: !!document.querySelector('.levelmeter.wide') }));
  ok('Recording setup lists inputs and shows a live input meter', dlg.inputs.length >= 2 && dlg.meter, dlg.inputs.join(', '));
  await page.selectOption('[data-testid=rec-input]', { index: 1 });
  await page.selectOption('[data-testid=rec-countin]', '1');
  await page.fill('[data-testid=rec-offset]', '0');
  await page.keyboard.press('Escape');
  const rs = await page.evaluate(() => window.__432.getProject().recording);
  ok('Input selection and count-in saved with the project', !!rs.inputDeviceId && rs.countInBars === 1, JSON.stringify({ dev: rs.inputDeviceId?.slice(0, 8), countIn: rs.countInBars }));

  // ---- loop recording: count-in (1 bar = 2 s) then 3 passes of a 2 s loop
  await page.click('[data-testid=record]');
  const seenCountIn = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 2000) { const ci = await page.evaluate(() => window.__432.ui.get().countIn); if (ci != null) seenCountIn.add(ci); await sleep(100); }
  ok('Count-in counts down before recording', seenCountIn.size >= 3, [...seenCountIn].join(','));
  await sleep(6500);
  await page.click('[data-testid=stop]');
  await page.waitForFunction(() => !window.__432.ui.get().recording); await page.evaluate(() => window.__432.recordingSettled());
  const lt = await page.evaluate(() => { const c = window.__432.getProject().clips.find((x) => x.type === 'audio' && x.takes?.length); return { id: c.id, start: c.start, length: c.length, takes: c.takes.map((t) => ({ n: t.name, off: +t.offset.toFixed(3), a: t.assetId.slice(0, 6) })), active: c.activeTake }; });
  const diffs = lt.takes.slice(1).map((t, i) => t.off - lt.takes[i].off);
  ok('Loop recording made 3 separate take lanes', lt.takes.length === 3 && lt.start === 0 && lt.length === 4, JSON.stringify(lt.takes));
  ok('Each take lines up with one pass of the loop (2.000 s apart)', diffs.every((d) => Math.abs(d - 2) < 0.03), diffs.map((d) => d.toFixed(3)).join(', '));

  // ---- comp a phrase: drag across take 2 over beats 1–2
  await page.evaluate((id) => window.__432.ui.set({ selectedClipIds: [id], editorTab: 'clip' }), lt.id);
  await page.waitForSelector('[data-testid=take-1] .takewave');
  const lane = await page.locator('[data-testid=take-1] .takewave').boundingBox();
  await page.mouse.move(lane.x + lane.width * 0.25, lane.y + 15); await page.mouse.down();
  await page.mouse.move(lane.x + lane.width * 0.5, lane.y + 15, { steps: 5 }); await page.mouse.up();
  const comp = await page.evaluate((id) => {
    const H = window.__432, p = H.getProject(), c = p.clips.find((x) => x.id === id);
    const segs = H.audioSegments(c, p.bpm).segs.map((s) => ({ take: c.takes.findIndex((t) => t.id === s.takeId), at: +s.at.toFixed(3), dur: +s.dur.toFixed(3), off: +s.bufOffset.toFixed(3) }));
    return { comp: c.comp, segs, takes: c.takes.map((t) => t.offset) };
  }, lt.id);
  const mid = comp.segs[1];
  ok('Comp: phrase from take 2 placed in beats 1–2', comp.comp.length === 1 && comp.comp[0].from === 1 && comp.comp[0].to === 2 && comp.comp[0].takeId, JSON.stringify(comp.comp));
  ok('Comp plays take 3 · take 2 · take 3 with aligned source times', comp.segs.length === 3 && mid.take === 1 && comp.segs[0].take === 2 && Math.abs(mid.off - (comp.takes[1] + 0.5 - 0.004)) < 0.002, JSON.stringify(comp.segs));
  const aud = await page.evaluate(async (id) => {
    const H = window.__432;
    await H.C.auditionTake(id, H.getProject().clips.find((c) => c.id === id).takes[0].id);
    await new Promise((r) => setTimeout(r, 400));
    const r1 = { playing: H.engine.playing, voices: H.engine.activeVoiceCount() };
    H.C.stopTransport();
    await H.C.auditionTake(id, null);
    await new Promise((r) => setTimeout(r, 400));
    const r2 = { playing: H.engine.playing, voices: H.engine.activeVoiceCount() };
    H.C.stopTransport();
    return { r1, r2 };
  }, lt.id);
  ok('Audition a single take and the comp', aud.r1.playing && aud.r1.voices > 0 && aud.r2.playing && aud.r2.voices > 0, JSON.stringify(aud));
  const exp = await page.evaluate(async () => { const H = window.__432; const b = await H.renderProject(H.getProject(), { from: 0, to: 4, tail: 0.1 }); const d = b.getChannelData(0); let e = 0; for (const v of d) e += v * v; return Math.sqrt(e / d.length); });
  ok('Comped takes render in export', exp > 0.001, `rms ${exp.toFixed(4)}`);

  // ---- overdub (loop off): recording over a recorded clip adds a take lane
  await page.evaluate(() => { const H = window.__432; H.commit((d) => { d.loop.enabled = false; d.recording.countInBars = 0; }); H.ui.set({ playhead: 8 }); });
  await page.click('[data-testid=record]'); await sleep(1500);
  await page.click('[data-testid=stop]');
  await page.waitForFunction(() => !window.__432.ui.get().recording); await page.evaluate(() => window.__432.recordingSettled());
  await page.evaluate(() => window.__432.ui.set({ playhead: 8 }));
  await page.click('[data-testid=record]'); await sleep(1500); await page.click('[data-testid=stop]');
  await page.waitForFunction(() => !window.__432.ui.get().recording); await page.evaluate(() => window.__432.recordingSettled());
  const od = await page.evaluate(() => { const p = window.__432.getProject(); return p.clips.filter((c) => c.type === 'audio' && c.recorded && c.start >= 8).map((c) => ({ start: c.start, takes: c.takes?.length ?? 1 })); });
  ok('Overdub over an earlier take becomes a new take lane', od.length === 1 && od[0].takes === 2, JSON.stringify(od));

  // ---- input monitoring audible through the track; disconnected input keeps what was captured
  const mon = async (on, at) => {
    await page.evaluate(([v, b]) => { const H = window.__432; H.commit((d) => { d.recording.monitor = v; }); H.ui.set({ playhead: b }); }, [on, at]);
    await page.click('[data-testid=record]');
    let mx = 0;
    for (let i = 0; i < 12; i++) { await sleep(100); mx = Math.max(mx, await page.evaluate(() => { const e = window.__432.engine; const b = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(b); let s = 0; for (const v of b) s = Math.max(s, Math.abs(v)); return s; })); }
    return mx;
  };
  const monOn = await mon(true, 400);
  // simulate unplugging the input mid-take
  await page.evaluate(() => window.__432.recInputTrack().dispatchEvent(new Event('ended')));
  await page.waitForFunction(() => !window.__432.ui.get().recording); await page.evaluate(() => window.__432.recordingSettled());
  const lost = await page.evaluate(() => ({ clip: window.__432.getProject().clips.some((c) => c.type === 'audio' && c.recorded && c.start >= 399), toast: [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ') }));
  ok('Input monitoring routes the input through the track', monOn > 0.01, `peak ${monOn.toFixed(3)}`);
  ok('Input disconnected mid-take: recording stops, captured audio kept, user told', lost.clip && /disconnected/i.test(lost.toast), lost.toast.slice(0, 100));
  const monOff = await mon(false, 600);
  await page.click('[data-testid=stop]');
  await page.waitForFunction(() => !window.__432.ui.get().recording); await page.evaluate(() => window.__432.recordingSettled());
  ok('Monitoring off: input is not heard', monOff < 0.005, `peak ${monOff.toFixed(4)}`);

  // ---- tuning view: key + reference note
  await page.click('[data-testid=badge432]');
  await page.selectOption('[data-testid=key-tonic]', '2');
  await page.click('[data-testid=ref-tonic]');
  await page.waitForTimeout(500);
  const ref = await page.evaluate(() => { const e = window.__432.engine; const b = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(b); return { hz: window.__432dsp.yin(b, e.ctx.sampleRate).freq, label: document.querySelector('[data-testid=ref-tonic]').textContent, rows: document.querySelectorAll('.dialog tbody tr').length }; });
  ok('Tuning View: reference note in the selected key (D4 at 432 = 288.33 Hz)', Math.abs(ref.hz - 288.33) < 0.6 && /D4 · 288.33/.test(ref.label), `${ref.hz.toFixed(2)} Hz · ${ref.label}`);
  ok('Tuning View lists per-track/clip status', ref.rows >= 4, `${ref.rows} rows`);
  await page.keyboard.press('Escape');

  // ---- 440 test tone: one-click conversion; frequency changes, duration unchanged
  await page.evaluate(() => { const H = window.__432; const a = H.getProject().tracks.find((t) => t.kind === 'audio'); H.ui.set({ selectedTrackId: a.id, playhead: 40 }); H.commit((d) => { d.tracks.forEach((t) => { t.mute = false; }); }); });
  await pick(page, 'Add track', toneFile);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.name === 'test-tone-440'));
  await page.selectOption('[data-testid=source-tuning]', '440');
  await page.click('[data-testid=convert-440]');
  await page.waitForFunction(() => !document.querySelector('[data-testid=processing]'), null, { timeout: 30000 });
  const conv = await page.evaluate(async () => {
    const H = window.__432, p = H.getProject(), c = p.clips.find((x) => x.name === 'test-tone-440');
    const o = await window.__432assets.getDecoded(c.assetId), r = await window.__432assets.getProcessed(c.assetId, -31.76665363342928);
    const y = window.__432dsp.yin;
    const m = Math.floor(o.length / 2);
    const ex = await H.renderProject(p, { from: c.start, to: c.start + c.length, tail: 0 });
    return { o: y(o.getChannelData(0).subarray(m, m + 4096), o.sampleRate).freq, r: y(r.getChannelData(0).subarray(m, m + 4096), r.sampleRate).freq, ol: o.length, rl: r.length, convert: c.convert440, exportSec: ex.duration };
  });
  ok('440 test tone converted: 440.0 → 432.0 Hz', Math.abs(conv.o - 440) < 0.3 && Math.abs(conv.r - 432) < 0.3 && conv.convert, `${conv.o.toFixed(2)} → ${conv.r.toFixed(2)} Hz`);
  ok('…duration and timing unchanged (sample-exact)', conv.ol === conv.rl && Math.abs(conv.exportSec - 3) < 0.001, `${conv.ol} = ${conv.rl} samples, export ${conv.exportSec.toFixed(3)} s`);

  // ---- region cents on a selected region (shift-drag on the waveform)
  await page.click('[data-testid=undo-convert]');
  const wf = await page.locator('[data-testid=waveform]').boundingBox();
  await page.keyboard.down('Shift');
  await page.mouse.move(wf.x + wf.width * 0.5, wf.y + wf.height / 2); await page.mouse.down();
  await page.mouse.move(wf.x + wf.width * 0.9, wf.y + wf.height / 2, { steps: 6 }); await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.evaluate(() => { const r = document.querySelector('.box input[type=range][min="-100"][max="100"][step="0.5"]'); });
  const knob = page.locator('.box:has(h4:has-text("Region pitch")) input[type=range]').first();
  await knob.evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '-100'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('[data-testid=region-apply]');
  const reg = await page.evaluate(async () => {
    const H = window.__432, p = H.getProject(), c = p.clips.find((x) => x.name === 'test-tone-440');
    const r = await window.__432assets.getRendered(c.assetId, { cents: 0, stretch: 1, regions: c.pitchRegions });
    const y = window.__432dsp.yin, d = r.getChannelData(0);
    return { regions: c.pitchRegions, before: y(d.subarray(SRm(0.5), SRm(0.5) + 4096), r.sampleRate).freq, inside: y(d.subarray(SRm(2.2), SRm(2.2) + 4096), r.sampleRate).freq, len: r.length };
    function SRm(s) { return Math.floor(s * r.sampleRate); }
  });
  ok('Region-only pitch edit: selected region −100 ¢, rest untouched, length kept', reg.regions.length === 1 && Math.abs(reg.before - 440) < 0.5 && Math.abs(reg.inside - 415.3) < 0.8 && reg.len === 3 * 44100, `${reg.before.toFixed(1)} Hz outside, ${reg.inside.toFixed(1)} Hz inside`);

  // ---- monophonic correction with adjustable strength; vibrato kept
  await page.evaluate(() => window.__432.ui.set({ playhead: 60 }));
  await pick(page, 'Add track', vocalFile);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.name === 'vocal-sharp'));
  await page.click('[data-testid=correction-analyse]');
  await page.waitForFunction(() => window.__432.getProject().clips.find((c) => c.name === 'vocal-sharp').correction, null, { timeout: 20000 });
  const corr = await page.evaluate(async () => {
    const H = window.__432, p = H.getProject(); let c = p.clips.find((x) => x.name === 'vocal-sharp');
    H.commit((d) => { d.clips.find((x) => x.id === c.id).correction.strength = 1; });
    c = H.getProject().clips.find((x) => x.name === 'vocal-sharp');
    const spec = { cents: 0, stretch: 1, regions: c.correction.regions.map((r) => ({ ...r, cents: r.cents * c.correction.strength })) };
    const r = await window.__432assets.getRendered(c.assetId, spec);
    const d = r.getChannelData(0), y = window.__432dsp.yin, sr = r.sampleRate;
    const centsAt = (t) => { const f = y(d.subarray(Math.floor(t * sr), Math.floor(t * sr) + 2048), sr, 100, 1000).freq; const m = 69 + 12 * Math.log2(f / 432); return (m - Math.round(m)) * 100; };
    const notes = [0, 1, 2].map((k) => { const vals = []; for (let t = k * 0.7 + 0.12; t < k * 0.7 + 0.58; t += 0.02) vals.push(centsAt(t)); const mean = vals.reduce((s, v) => s + v, 0) / vals.length; const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length); return { mean: +mean.toFixed(1), sd: +sd.toFixed(1) }; });
    return { n: c.correction.regions.length, cents: c.correction.regions.map((r) => +r.cents.toFixed(1)), notes };
  });
  ok('Note correction finds each note (default strength applies only when set)', corr.n === 3 && corr.cents.every((x) => Math.abs(x + 20) < 3), JSON.stringify(corr.cents));
  ok('At 100 % each note sits on the 432 grid; vibrato depth preserved', corr.notes.every((n) => Math.abs(n.mean) < 3 && n.sd > 5), JSON.stringify(corr.notes));

  // ---- ambiguous / polyphonic material stays unknown
  await page.evaluate(() => window.__432.ui.set({ playhead: 70 }));
  await pick(page, 'Add track', chordFile);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.name === 'chord'));
  await page.click('button:has-text("Estimate pitch")');
  await page.waitForTimeout(1500);
  const ch = await page.evaluate(() => { const c = window.__432.getProject().clips.find((x) => x.name === 'chord'); return { est: c.estimate, src: c.sourceTuning }; });
  ok('Polyphonic material: no estimate, stays “unknown”', ch.est === null && ch.src === 'unknown', JSON.stringify(ch));
  await page.screenshot({ path: path.join(outDir, 'stage3.png') });
  ok('Stage 3: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
};
