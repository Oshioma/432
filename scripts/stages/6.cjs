// Stage 6: exports (WAV / stems / MIDI with tuning), export accuracy, playback ↔ export consistency,
// session robustness, keyboard shortcuts and error feedback.
const { stages, open, ok, wavBuf, sine, outDir, path, fs } = require('../stages.cjs');
const { unzipSync, strFromU8, zipSync, strToU8 } = require('fflate');
const { Midi } = require('@tonejs/midi');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = (page, fn, arg) => page.evaluate(fn, arg);
const SR = 44100;

function readWav(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 12, info = '', fmt = {}, data = null;
  while (p + 8 <= v.byteLength) {
    const id = buf.toString('ascii', p, p + 4), size = v.getUint32(p + 4, true);
    if (id === 'fmt ') fmt = { ch: v.getUint16(p + 10, true), sr: v.getUint32(p + 12, true), bits: v.getUint16(p + 22, true) };
    if (id === 'data') data = { off: p + 8, len: size };
    if (id === 'LIST') info = buf.toString('utf8', p + 12, p + 8 + size);
    p += 8 + size + (size & 1);
  }
  const bps = fmt.bits / 8, frames = data.len / (bps * fmt.ch);
  const ch = [new Float32Array(frames), new Float32Array(frames)];
  for (let i = 0; i < frames; i++) for (let c = 0; c < fmt.ch; c++) {
    const o = data.off + (i * fmt.ch + c) * bps;
    ch[c][i] = fmt.bits === 16 ? v.getInt16(o, true) / 32768 : (((v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16)) << 8) >> 8) / 8388608;
  }
  return { ...fmt, nch: fmt.ch, frames, info, data: ch };
}
async function download(page, clickSel) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click(clickSel)]);
  const file = path.join(outDir, dl.suggestedFilename());
  await dl.saveAs(file);
  return { name: dl.suggestedFilename(), buf: fs.readFileSync(file) };
}

stages[6] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => d.accept());

  // =============== exports from a realistic demo (Late Night: kit + bass + keys, comp, reverb/delay sends)
  await page.click('[data-testid=project-menu]'); await page.hover('[data-testid=menu-demos]'); await page.click('[data-testid="demo-Late Night"]');
  await page.waitForFunction(() => window.__432.getProject().name.includes('Late Night'));
  // keep the master below the limiter so stems can be compared with the mix
  await H(page, () => window.__432.C.setMaster((m) => { m.volume = 0.3; }));
  await page.keyboard.press('Control+Shift+E');
  await page.waitForSelector('[data-testid=exp-wav]');
  ok('Ctrl+Shift+E opens the export dialog', true);
  await page.selectOption('[data-testid=exp-sr]', '48000');
  await page.selectOption('[data-testid=exp-bits]', '24');
  const mix = await download(page, '[data-testid=exp-wav]');
  const mw = readWav(mix.buf);
  const endSec = await H(page, () => window.__432.beatsToSec(window.__432.projectEndBeat(window.__432.getProject()), window.__432.getProject().bpm));
  ok('Mix WAV: 48 kHz / 24-bit stereo, tagged A4 = 432 Hz, includes effect tail', mw.sr === 48000 && mw.bits === 24 && mw.nch === 2 && /A4 = 432 Hz/.test(mw.info) && mw.frames / 48000 > endSec + 2,
    `${mix.name}: ${mw.sr} Hz ${mw.bits}-bit ${(mw.frames / 48000).toFixed(2)} s (song ${endSec.toFixed(2)} s)`);
  // export options persist (draft) across a refresh
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.name.includes('Late Night'));
  await page.click('[data-testid=export-more]');
  ok('Export choices survive a refresh', (await page.inputValue('[data-testid=exp-sr]')) === '48000' && (await page.inputValue('[data-testid=exp-bits]')) === '24');
  await page.selectOption('[data-testid=exp-sr]', '44100');

  // processed stems
  await page.check('[data-testid=exp-processed]');
  const sp = await download(page, '[data-testid=exp-stems]');
  const zp = unzipSync(new Uint8Array(sp.buf));
  const procNames = Object.keys(zp).filter((n) => n.endsWith('.wav'));
  const procW = procNames.map((n) => readWav(Buffer.from(zp[n])));
  const readme = strFromU8(zp['README.txt'] ?? new Uint8Array());
  ok('Processed stems: one per track, identical length, README explains shared FX + alignment', procNames.length === 3 && new Set(procW.map((w) => w.frames)).size === 1 && /HOW SHARED EFFECTS/.test(readme) && /bar 1/.test(readme),
    procNames.join(' | '));
  // the mix rendered at 44.1 for comparison (limiter not engaged at master 0.3)
  const mix44 = await H(page, async () => { const b = await window.__432.renderProject(window.__432.getProject(), { limiter: false }); return { l: Array.from(b.getChannelData(0)), len: b.length }; });
  const sum = new Float32Array(procW[0].frames);
  for (const w of procW) for (let i = 0; i < w.frames; i++) sum[i] += w.data[0][i];
  let err = 0, ref = 0;
  for (let i = 0; i < Math.min(sum.length, mix44.len); i++) { err += (sum[i] - mix44.l[i]) ** 2; ref += mix44.l[i] ** 2; }
  const snr = 10 * Math.log10(ref / Math.max(1e-12, err));
  ok('Processed stems sum to the mix before the limiter (time-aligned)', mix44.len === sum.length && snr > 40, `length ${sum.length}/${mix44.len}, null-test ${snr.toFixed(1)} dB`);
  // dry stems + FX returns
  await page.check('[data-testid=exp-dry]');
  const sd = await download(page, '[data-testid=exp-stems]');
  const zd = unzipSync(new Uint8Array(sd.buf));
  const dryNames = Object.keys(zd).filter((n) => n.endsWith('.wav'));
  const dryW = dryNames.map((n) => readWav(Buffer.from(zd[n])));
  const dsum = new Float32Array(dryW[0].frames);
  for (const w of dryW) for (let i = 0; i < w.frames; i++) dsum[i] += w.data[0][i] * 0.3; // dry + fx are before master volume (0.3)
  err = 0; for (let i = 0; i < dsum.length; i++) err += (dsum[i] - mix44.l[i]) ** 2;
  const snr2 = 10 * Math.log10(ref / Math.max(1e-12, err));
  ok('Dry stems + FX-returns stem sum to the mix before master volume/limiter', dryNames.length === 4 && dryNames.some((n) => /FX returns/.test(n)) && snr2 > 40, `${dryNames.length} files, null-test ${snr2.toFixed(1)} dB`);
  await page.keyboard.press('Escape');

  // =============== MIDI export → open in an empty project → note 69 sounds at 432 Hz through our instruments
  await page.click('[data-testid=export-more]');
  const md = await download(page, '[data-testid=exp-midi]');
  await page.waitForSelector('[data-testid=midi-tuning]');
  ok('MIDI export shows how to set A4 = 432 Hz in other DAWs', /Logic Pro/.test(await page.locator('[data-testid=midi-tuning]').innerText()));
  await page.keyboard.press('Escape');
  const midi = new Midi(md.buf);
  const txt = md.buf.toString('latin1');
  ok('MIDI file: tempo, tracks, section markers and 432 tuning data', Math.round(midi.header.tempos[0].bpm) === 82 && midi.tracks.filter((t) => t.notes.length).length === 3 && /A4 = 432 Hz/.test(txt) && txt.includes('\xf0\x07\x7f\x7f\x04\x03') && midi.header.meta.some((m) => m.type === 'marker' && m.text === 'A2'),
    `${md.name}: ${midi.tracks.length} chunks, ${midi.tracks.reduce((n, t) => n + t.notes.length, 0)} notes`);
  // a one-note MIDI file made by 432 Studio itself: note 69
  const m69 = await H(page, async () => {
    const H = window.__432;
    const p = { ...H.getProject(), tracks: [{ ...H.getProject().tracks[2], id: 't69' }], clips: [{ id: 'c69', type: 'midi', trackId: 't69', name: 'A', start: 0, length: 4, notes: [{ id: 'n', pitch: 69, start: 0, length: 3, velocity: 100 }] }], sections: [] };
    return Array.from(H.exportMidiFile(p));
  });
  const midFile = path.join(outDir, 'note69.mid');
  fs.writeFileSync(midFile, Buffer.from(m69));
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(page, async (bytes) => { await window.__432.C.importFiles([new File([new Uint8Array(bytes)], 'note69.mid', { type: 'audio/midi' })]); }, m69);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'midi'));
  const hz = await H(page, async () => {
    const H = window.__432;
    const out = {};
    const base = H.getProject();
    const mt = base.tracks.find((t) => base.clips.some((c) => c.trackId === t.id && c.type === 'midi'));
    const yinHz = async (track) => { const p = { ...base, tracks: [track], clips: base.clips.filter((c) => c.trackId === mt.id) }; const b = await H.renderProject(p, { tail: 0.3 }); return window.__432dsp.yin(b.getChannelData(0).slice(22050, 22050 + 8192), b.sampleRate).freq; };
    for (const preset of ['Pure Sine', 'Warm Keys', 'Soft Keys']) out[preset] = await yinHz({ ...mt, synth: { ...H.SYNTH_PRESETS[preset] } });
    return { out, pitch: base.clips.find((c) => c.type === 'midi').notes[0].pitch };
  });
  const cents = (f) => 1200 * Math.log2(f / 432);
  ok('Exported MIDI note 69, re-imported, renders at 432 Hz', hz.pitch === 69 && Object.values(hz.out).every((f) => Math.abs(cents(f)) < 2),
    Object.entries(hz.out).map(([k, f]) => `${k} ${f.toFixed(2)} Hz`).join(' · '));

  // =============== WAV respects trims, fades, automation, mute/solo and mixer
  const acc = await H(page, async (wav) => {
    const H = window.__432;
    await H.C.importFiles([new File([new Uint8Array(wav)], 'ramp.wav', { type: 'audio/wav' })], { beat: 0 });
    const p0 = H.getProject();
    const clip = p0.clips.find((c) => c.type === 'audio');
    const at = p0.tracks.find((t) => t.id === clip.trackId);
    const bpm = p0.bpm, spb = 60 / bpm;
    const amp = (b, t0, t1) => { const d = b.getChannelData(0), a = Math.floor(t0 * b.sampleRate), z = Math.floor(t1 * b.sampleRate); let m = 0; for (let i = a; i < z; i++) m = Math.max(m, Math.abs(d[i])); return m; };
    const ampR = (b, t0, t1) => { const d = b.getChannelData(1), a = Math.floor(t0 * b.sampleRate), z = Math.floor(t1 * b.sampleRate); let m = 0; for (let i = a; i < z; i++) m = Math.max(m, Math.abs(d[i])); return m; };
    const neutral = { ...at, volume: 1, pan: 0, mute: false, solo: false, automation: [], fx: { ...at.fx, sendReverb: 0, sendDelay: 0, comp: { ...at.fx.comp, on: false }, eq: { ...at.fx.eq, low: 0, mid: 0, high: 0 } } };
    const proj = (track, c, extra = {}) => ({ ...p0, master: { ...p0.master, volume: 1 }, tracks: [track], clips: [c], ...extra });
    const r = {};
    // source: 4 s, amplitude = 0.1 + 0.2 * t (seconds), sine 216 Hz. Rendered without the limiter so gains are linear;
    // every check is a ratio against the untouched render at the same moment.
    const R = (track, c, extra) => H.renderProject(proj(track, c, extra), { tail: 0.2, limiter: false });
    const plain = await R(neutral, { ...clip, fadeIn: 0, fadeOut: 0 });
    const P = (t) => amp(plain, t - 0.02, t + 0.02);
    let b = await R(neutral, { ...clip, offset: 1, fadeIn: 0, fadeOut: 0, length: clip.length - 1 / spb });
    r.trim = amp(b, 0.48, 0.52) / P(1.5); // source t = 1.5 now plays at 0.5 s → ratio 1
    b = await R(neutral, { ...clip, fadeIn: 1, fadeOut: 1 });
    r.fade = [amp(b, 0.23, 0.27) / P(0.25), amp(b, 0.48, 0.52) / P(0.5), amp(b, 1.98, 2.02) / P(2), amp(b, 3.48, 3.52) / P(3.5)];
    b = await R({ ...neutral, volume: 0.5 }, { ...clip, fadeIn: 0, fadeOut: 0 });
    r.vol = amp(b, 1.98, 2.02) / P(2);
    b = await R({ ...neutral, pan: -1 }, { ...clip, fadeIn: 0, fadeOut: 0 });
    r.pan = [amp(b, 1.9, 2.1) / P(2), ampR(b, 1.9, 2.1)];
    b = await R({ ...neutral, mute: true }, { ...clip });
    r.mute = amp(b, 0, 3.9);
    const other = { ...neutral, id: 'other', solo: true };
    b = await H.renderProject({ ...proj(neutral, clip), tracks: [neutral, other] }, { tail: 0.2 });
    r.solo = amp(b, 0, 3.9);
    // volume automation: 0 → 1 over the first 2 seconds
    b = await R({ ...neutral, automation: [{ id: 'a', param: 'volume', points: [{ beat: 0, value: 0 }, { beat: 2 / spb, value: 1 }] }] }, { ...clip, fadeIn: 0, fadeOut: 0 });
    r.auto = [amp(b, 0.48, 0.52) / P(0.5), amp(b, 0.98, 1.02) / P(1), amp(b, 2.98, 3.02) / P(3)];
    b = await R({ ...neutral, fx: { ...neutral.fx, eq: { ...neutral.fx.eq, low: 12 } } }, { ...clip, fadeIn: 0, fadeOut: 0 });
    r.eq = amp(b, 1.98, 2.02) / P(2);
    b = await R({ ...neutral, fx: { ...neutral.fx, comp: { on: true, threshold: -30, ratio: 8, attack: 0.003, release: 0.1, makeup: 0 } } }, { ...clip, fadeIn: 0, fadeOut: 0 });
    r.comp = [amp(b, 0.48, 0.52) / P(0.5), amp(b, 3.48, 3.52) / P(3.5)];
    return r;
  }, [...wavBuf(Float32Array.from({ length: 4 * SR }, (_, i) => (0.1 + 0.2 * i / SR) * Math.sin(2 * Math.PI * 216 * i / SR)))]);
  const f2 = (v) => (Array.isArray(v) ? v.map((x) => x.toFixed(3)).join(' / ') : v.toFixed(3));
  const within = (x, want, tol) => Math.abs(x - want) <= tol;
  ok('WAV respects trims (left trim plays later source audio)', within(acc.trim, 1, 0.03), `ratio ${f2(acc.trim)} (want 1.000)`);
  ok('WAV respects fades (linear in/out)', within(acc.fade[0], 0.25, 0.03) && within(acc.fade[1], 0.5, 0.03) && within(acc.fade[2], 1, 0.02) && within(acc.fade[3], 0.5, 0.05), `${f2(acc.fade)} (want .25 / .5 / 1 / .5)`);
  ok('WAV respects track volume and pan', within(acc.vol, 0.5, 0.01) && within(acc.pan[0], 2, 0.1) && acc.pan[1] < 1e-4, `vol ${f2(acc.vol)} · pan L (mono upmixed by StereoPanner, expect ≈2) ×${f2(acc.pan[0])} R ${acc.pan[1].toExponential(1)}`);
  ok('WAV respects mute and solo', acc.mute === 0 && acc.solo === 0, `mute ${acc.mute} · other soloed ${acc.solo}`);
  ok('WAV respects automation', within(acc.auto[0], 0.25, 0.03) && within(acc.auto[1], 0.5, 0.03) && within(acc.auto[2], 1, 0.02), `${f2(acc.auto)} (want .25 / .5 / 1)`);
  ok('WAV respects mixer EQ and compressor', acc.eq > 1.4 && acc.comp[1] < acc.comp[0] * 0.8, `low shelf +12 dB @216 Hz ×${f2(acc.eq)} · comp gain ${f2(acc.comp)} (more reduction when louder)`);

  // =============== playback ↔ export consistency (tap the live output, compare the envelope with the export)
  await page.click('[data-testid=project-menu]'); await page.hover('[data-testid=menu-demos]'); await page.click('[data-testid="demo-Late Night"]');
  await page.waitForFunction(() => window.__432.getProject().name.includes('Late Night') && window.__432.getProject().clips.length > 0);
  const cons = await H(page, async () => {
    const H = window.__432, e = H.engine, ctx = e.ctx, p = H.getProject();
    const from = 8, beats = 8, spb = 60 / p.bpm;
    const sp = ctx.createScriptProcessor(1024, 2, 2);
    const chunks = [];
    sp.onaudioprocess = (ev) => { chunks.push({ t: ev.playbackTime, d: new Float32Array(ev.inputBuffer.getChannelData(0)) }); };
    e.analyser.connect(sp); const z = ctx.createGain(); z.gain.value = 0; sp.connect(z).connect(ctx.destination);
    H.seekForTest(from);
    await e.play(from);
    const t0 = e.clock.timeOf(from);
    await new Promise((r) => setTimeout(r, (beats * spb + 0.6) * 1000));
    e.stop(0); sp.disconnect(); e.analyser.disconnect(sp);
    const sr = ctx.sampleRate;
    const live = new Float32Array(Math.round(beats * spb * sr));
    for (const c of chunks) { const off = Math.round((c.t - t0) * sr); for (let i = 0; i < c.d.length; i++) { const k = off + i; if (k >= 0 && k < live.length) live[k] = c.d[i]; } }
    const ex = await H.renderProject(p, { from, to: from + beats, tail: 0, sampleRate: sr });
    const exp = ex.getChannelData(0);
    // per-16th RMS envelopes
    const env = (x) => { const n = Math.floor(beats * 4), step = Math.floor(spb / 4 * sr), out = []; for (let k = 0; k < n; k++) { let s = 0; for (let i = k * step; i < (k + 1) * step && i < x.length; i++) s += x[i] * x[i]; out.push(Math.sqrt(s / step)); } return out; };
    const a = env(live), b = env(exp);
    const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
    const ma = mean(a), mb = mean(b);
    let num = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return { corr: num / Math.sqrt(da * db), ratio: ma / mb, outLat: e.outputLatency() };
  });
  ok('Playback and export match (16th-note envelope)', cons.corr > 0.9 && Math.abs(20 * Math.log10(cons.ratio)) < 1.5, `correlation ${cons.corr.toFixed(3)}, level diff ${(20 * Math.log10(cons.ratio)).toFixed(2)} dB`);

  // =============== session robustness on a realistic multi-track session
  await H(page, () => { const H = window.__432; const p = H.getProject(); H.commit((d) => { for (let i = 0; i < 6; i++) { const t = JSON.parse(JSON.stringify(p.tracks[i % 3])); t.id = `dup${i}`; t.name = `${t.name} ${i + 2}`; d.tracks.push(t); for (const c of p.clips.filter((x) => x.trackId === p.tracks[i % 3].id)) d.clips.push({ ...JSON.parse(JSON.stringify(c)), id: `dupc${i}${c.id}`, trackId: t.id }); } }); });
  const tracksN = await H(page, () => window.__432.getProject().tracks.length);
  // rapid seeks while playing
  await page.click('[data-testid=play]'); await sleep(400);
  const seekRes = [];
  for (const b of [24, 3, 17.5, 30, 0.25, 12]) { await H(page, (b) => window.__432.seekForTest(b), b); await sleep(250); seekRes.push(await H(page, () => window.__432.engine.currentBeat())); }
  await page.click('[data-testid=stop]'); await sleep(200);
  const voicesAfter = await H(page, () => window.__432.engine.activeVoiceCount());
  ok(`Seeking while playing a ${tracksN}-track session lands correctly; stop leaves no voices`, seekRes.every((x, i) => x >= [24, 3, 17.5, 30, 0.25, 12][i] && x < [24, 3, 17.5, 30, 0.25, 12][i] + 1.2) && voicesAfter === 0, seekRes.map((x) => x.toFixed(2)).join(', ') + ` · voices ${voicesAfter}`);
  // loop boundaries: a note crossing the loop end is cut at the end; notes at the loop start replay every pass
  const lb = await H(page, async () => {
    const H = window.__432, e = H.engine;
    H.commit((d) => { d.loop = { enabled: true, start: 4, end: 6 }; });
    H.seekForTest(5.5); await e.play(5.5);
    const seen = []; const t0 = performance.now();
    while (performance.now() - t0 < 3500) { seen.push(e.currentBeat()); await new Promise((r) => setTimeout(r, 30)); }
    e.stop(0); H.commit((d) => { d.loop.enabled = false; });
    const wraps = seen.filter((b, i) => i && b < seen[i - 1] - 1).length;
    return { min: Math.min(...seen), max: Math.max(...seen), wraps };
  });
  ok('Loop boundaries: transport stays inside the loop and wraps every pass', lb.min >= 4 - 0.01 && lb.max < 6.05 && lb.wraps >= 3, `range ${lb.min.toFixed(2)}–${lb.max.toFixed(2)}, ${lb.wraps} wraps`);
  // stop / restart many times
  let restartOk = true;
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Space'); await sleep(120 + (i % 3) * 60);
    await page.keyboard.press('Space'); await sleep(60);
    const v = await H(page, () => ({ playing: window.__432.engine.playing, voices: window.__432.engine.activeVoiceCount() }));
    if (v.playing || v.voices) restartOk = false;
  }
  await sleep(200);
  ok('Rapid stop/restart (Space ×16) leaves the engine idle and silent', restartOk && (await H(page, () => window.__432.engine.activeVoiceCount())) === 0);

  // =============== shortcuts
  await H(page, () => { window.__432.ui.set({ typing: false, playhead: 9 }); window.__432.engine.setPosition(9); });
  await page.keyboard.press('Home');
  const k1 = await H(page, () => window.__432.ui.get().playhead);
  await page.keyboard.press('ArrowRight'); const k2 = await H(page, () => window.__432.ui.get().playhead);
  await page.keyboard.press('Shift+ArrowRight'); const k3 = await H(page, () => window.__432.ui.get().playhead);
  await page.keyboard.press('End'); const k4 = await H(page, () => [window.__432.ui.get().playhead, window.__432.projectEndBeat(window.__432.getProject())]);
  const m0 = await H(page, () => window.__432.ui.get().metronome); await page.keyboard.press('m'); const m1 = await H(page, () => window.__432.ui.get().metronome); await page.keyboard.press('m');
  await page.keyboard.press('Shift+M'); const tab = await H(page, () => window.__432.ui.get().editorTab); await page.keyboard.press('Shift+M');
  const l0 = await H(page, () => window.__432.getProject().loop.enabled); await page.keyboard.press('l'); const l1 = await H(page, () => window.__432.getProject().loop.enabled); await page.keyboard.press('l');
  await page.keyboard.press('Control+s'); const saved = await page.waitForSelector('.toast:has-text("Saved on this device")', { timeout: 3000 }).then(() => 1, () => 0);
  await H(page, () => { const H = window.__432; const c = H.getProject().clips.find((x) => x.type === 'midi'); H.commit((d) => { d.clips.find((x) => x.id === c.id).notes[0].start = 0.07; }); H.ui.set({ selectedClipIds: [c.id], selectedNoteIds: [] }); });
  await page.keyboard.press('q'); const qd = await H(page, () => { const H = window.__432; const id = H.ui.get().selectedClipIds[0]; return H.getProject().clips.find((x) => x.id === id).notes[0].start; });
  await page.keyboard.press('Shift+Slash'); const help = await page.locator('text=Shortcuts & help').count(); await page.keyboard.press('Escape');
  ok('Keyboard shortcuts: Home, →, ⇧→, End, M, ⇧M, L, Ctrl+S, Q, ?', k1 === 0 && k2 === 4 && k3 === 5 && k4[0] === k4[1] && m1 === !m0 && tab === 'mixer' && l1 === !l0 && saved > 0 && qd === 0 && help > 0,
    JSON.stringify({ k1, k2, k3, end: k4, metro: [m0, m1], tab, loop: [l0, l1], saved, q: qd, help }));

  // =============== error feedback
  const toastText = () => page.locator('.toast').allInnerTexts().then((x) => x.join(' ¦ '));
  await H(page, async () => { await window.__432.C.importFiles([new File(['%PDF-1.4'], 'notes.pdf', { type: 'application/pdf' })]); });
  ok('Unsupported file type explained', /not a supported file \(\.pdf\)/.test(await toastText()));
  await H(page, async () => { const junk = new Uint8Array(4000); for (let i = 0; i < junk.length; i++) junk[i] = (i * 73) & 255; await window.__432.C.importFiles([new File([junk], 'broken.wav', { type: 'audio/wav' })]); });
  ok('Failed decode explained', /could not be decoded/.test(await toastText()), (await toastText()).slice(-160));
  await H(page, async () => { await window.__432.C.importFiles([new File(['MThd garbage'], 'bad.mid', { type: 'audio/midi' })]); });
  ok('Corrupt MIDI explained', /not a valid Standard MIDI File/.test(await toastText()));
  // incomplete backup: a real backup with one audio file removed from the zip
  await page.click('[data-testid=project-menu]'); await page.hover('[data-testid=menu-demos]'); await page.click('[data-testid="demo-Golden Hour"]');
  await page.waitForFunction(() => window.__432.getProject().name.includes('Golden Hour'));
  const [bdl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('[data-testid=project-menu]'); await page.click('text=Download project backup (.zip)'); })()]);
  const bfile = path.join(outDir, 'full-backup.zip'); await bdl.saveAs(bfile);
  const entries = unzipSync(new Uint8Array(fs.readFileSync(bfile)));
  const audioEntries = Object.keys(entries).filter((n) => n.startsWith('audio/'));
  let incompleteMsg = 'no audio in backup';
  if (audioEntries.length) {
    delete entries[audioEntries[0]];
    const inc = path.join(outDir, 'incomplete-backup.zip'); fs.writeFileSync(inc, Buffer.from(zipSync(entries)));
    await H(page, async (bytes) => { await window.__432.C.importFiles([new File([new Uint8Array(bytes)], 'incomplete-backup.zip', { type: 'application/zip' })]); }, [...fs.readFileSync(inc)]);
    await sleep(500);
    incompleteMsg = await toastText();
  }
  ok('Incomplete backup restores with a warning naming the missing audio', /Missing audio file/.test(incompleteMsg), incompleteMsg.slice(-160));
  // storage full: the next save fails → clear message; edits retried and saved once space is back
  const quota = await H(page, async () => {
    const H = window.__432; const orig = H.idb.putProject;
    H.idb.putProject = async () => { throw new DOMException('quota', 'QuotaExceededError'); };
    H.commit((d) => { d.name = d.name + ' (q)'; });
    await new Promise((r) => setTimeout(r, 700));
    const msg = [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' ¦ ');
    H.idb.putProject = orig;
    await new Promise((r) => setTimeout(r, 2600));
    const stored = await H.idb.getProject(H.getProject().id);
    return { msg, storedName: stored?.name, name: H.getProject().name, after: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' ¦ ') };
  });
  ok('Storage-full save error explained, then retried and saved', /Browser storage is full/.test(quota.msg) && quota.storedName === quota.name && /Saving works again/.test(quota.after), `stored “${quota.storedName}”`);
  // denied microphone permission
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
    const p2 = await ctx.newPage();
    await p2.goto(process.argv[3] ?? 'http://localhost:4173');
    await p2.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
    await p2.evaluate(() => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'audio'); if (t) H.commit((d) => { d.tracks.forEach((x) => { x.armed = x.id === t.id; }); }); });
    await p2.click('[data-testid=record]').catch(() => {});
    await sleep(800);
    const t = (await p2.locator('.toast').allInnerTexts()).join(' ');
    ok('Microphone permission denied explained', /microphone|permission/i.test(t), t.slice(0, 140));
    await ctx.close();
  }

  // =============== a short recording with the loop on is kept (it used to be discarded: "too short for a full pass")
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.click('[data-testid=add-audio]');
  await H(page, () => { const H = window.__432; H.commit((d) => { d.tracks.forEach((x) => { x.armed = x.kind === 'audio'; }); d.recording.countInBars = 0; d.recording.loopTakes = true; d.bpm = 120; d.loop = { enabled: true, start: 0, end: 32 }; }); H.ui.set({ playhead: 0 }); H.engine.setPosition(0); });
  await page.click('[data-testid=record]'); await sleep(1500);
  await page.click('[data-testid=stop]');
  await page.waitForFunction(() => !window.__432.ui.get().recording, null, { timeout: 30000 }); await H(page, () => window.__432.recordingSettled());
  const shortLoop = await H(page, async () => {
    const H = window.__432; const P = H.getProject(); const c = P.clips.find((x) => x.type === 'audio');
    const toast = document.querySelector('.toast')?.textContent ?? '';
    if (!c) return { clip: false, toast };
    const b = await H.renderProject(P, { from: 0, to: 4, tail: 0 }); const d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    return { clip: true, takes: c.takes?.length ?? 0, peak: pk, toast };
  });
  ok('Short recording with the loop on is kept as a take and plays back (not discarded)', shortLoop.clip && shortLoop.takes === 1 && shortLoop.peak > 0.01 && !/too short/.test(shortLoop.toast), JSON.stringify(shortLoop));

  // =============== long recording + reload recovery
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.click('[data-testid=add-audio]');
  await H(page, () => { const H = window.__432; H.commit((d) => { d.tracks.forEach((x) => { x.armed = x.kind === 'audio'; }); d.recording.countInBars = 0; }); });
  await page.click('[data-testid=record]');
  await sleep(62000);
  await page.click('[data-testid=stop]');
  await page.waitForFunction(() => !window.__432.ui.get().recording, null, { timeout: 30000 }); await H(page, () => window.__432.recordingSettled());
  const longRec = await H(page, async () => { const H = window.__432; const c = H.getProject().clips.find((x) => x.type === 'audio'); const b = await H.getDecoded(c.assetId); let pk = 0; const d = b.getChannelData(0); for (let i = 0; i < d.length; i += 7) pk = Math.max(pk, Math.abs(d[i])); return { sec: b.duration, pk, lenSec: H.beatsToSec(c.length, H.getProject().bpm) }; });
  ok('Long recording (≈60 s) captured completely and saved as an original', longRec.sec > 59 && longRec.sec < 64 && longRec.pk > 0.01 && Math.abs(longRec.lenSec - longRec.sec) < 0.6, `${longRec.sec.toFixed(2)} s, clip ${longRec.lenSec.toFixed(2)} s, peak ${longRec.pk.toFixed(2)}`);
  // reload immediately after an edit (before the save debounce) and mid-recording
  await H(page, () => { window.__432.commit((d) => { d.name = 'Reload recovery'; d.bpm = 111; }); });
  await page.reload();
  await page.waitForFunction(() => window.__432?.getProject()?.name === 'Reload recovery');
  const rr = await H(page, () => ({ bpm: window.__432.getProject().bpm, clips: window.__432.getProject().clips.length }));
  ok('Edit made just before reload is recovered', rr.bpm === 111 && rr.clips === 1, JSON.stringify(rr));
  await page.click('[data-testid=record]'); await sleep(2500);
  await page.reload();
  await page.waitForFunction(() => window.__432?.getProject()?.name === 'Reload recovery');
  await sleep(500);
  const rr2 = await H(page, async () => { const H = window.__432; const p = H.getProject(); const ok = []; for (const c of p.clips.filter((x) => x.type === 'audio')) { try { await H.getDecoded(c.assetId); ok.push(true); } catch { ok.push(false); } } return { clips: p.clips.length, playable: ok.every(Boolean), recording: H.ui.get().recording }; });
  ok('Reload during recording: project reopens intact and playable (interrupted take discarded)', rr2.clips >= 1 && rr2.playable && !rr2.recording, JSON.stringify(rr2));
  await page.screenshot({ path: path.join(outDir, 'stage6.png') });
  ok('No page errors during Stage 6', errors.filter((e) => !/QuotaExceeded|quota/.test(e)).length === 0, errors.slice(0, 3).join(' | '));
};
