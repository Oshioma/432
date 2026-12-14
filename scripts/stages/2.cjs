// Stage 2 checkpoint: slice a drum loop onto pads, build a pattern, import a MIDI bassline, play together.
const { stages, open, ok, rms, wavBuf, sine, drumLoop, outDir, path, fs } = require('../stages.cjs');
const { Midi } = require('@tonejs/midi');

const pick = async (page, buttonText, file) => {
  const input = page.locator(`button:has-text("${buttonText}") + input[type=file]`).first();
  await input.setInputFiles(file);
};

stages[2] = async (browser) => {
  const loopFile = path.join(outDir, 'drum-loop-120.wav');
  fs.writeFileSync(loopFile, wavBuf(drumLoop()));
  const bassFile = path.join(outDir, 'bassline.mid');
  const m = new Midi(); m.header.setTempo(120);
  const tr = m.addTrack(); tr.name = 'Bassline';
  [45, 45, 48, 50, 45, 43, 45, 52].forEach((n, i) => tr.addNote({ midi: n - 12, time: i * 0.5, duration: 0.45, velocity: 0.9 }));
  fs.writeFileSync(bassFile, Buffer.from(m.toArray()));
  const sineFile = path.join(outDir, 'sine-440-pad.wav');
  fs.writeFileSync(sineFile, wavBuf(sine(440, 1)));

  const { page, errors } = await open(browser);
  await page.evaluate(() => window.__432.C.stopTransport());

  // ---- MIDI controller: stuck notes and disconnect
  const midiRes = await page.evaluate(async () => {
    const H = window.__432, p = H.getProject();
    const keys = p.tracks.find((t) => t.kind === 'synth');
    H.ui.set({ selectedTrackId: keys.id });
    H.C.handleMidi({ type: 'on', note: 60, velocity: 0.8 });
    H.C.handleMidi({ type: 'on', note: 64, velocity: 0.8 });
    H.C.handleMidi({ type: 'on', note: 64, velocity: 0.8 }); // repeated note-on (lost note-off)
    await new Promise((r) => setTimeout(r, 120));
    const before = { held: H.C.heldNoteCount(), live: H.engine.liveVoiceCount() };
    H.C.handleMidi({ type: 'allOff', reason: 'disconnect' });
    await new Promise((r) => setTimeout(r, 50));
    return { before, after: { held: H.C.heldNoteCount(), live: H.engine.liveVoiceCount() } };
  });
  ok('MIDI: repeated note-on does not leak a voice', midiRes.before.held === 2 && midiRes.before.live === 2, JSON.stringify(midiRes.before));
  ok('MIDI: controller disconnect releases every held note', midiRes.after.held === 0 && midiRes.after.live === 0, JSON.stringify(midiRes.after));

  // ---- pad sampler: load loop into the drum track's slicer through the UI
  const drumsId = await page.evaluate(() => { const p = window.__432.getProject(); const d = p.tracks.find((t) => t.kind === 'drums'); window.__432.ui.set({ selectedTrackId: d.id, selectedClipIds: [], editorTab: 'instrument', drumSlicer: true }); return d.id; });
  await page.waitForSelector('text=Load loop to slice…');
  await pick(page, 'Load loop to slice…', loopFile);
  await page.waitForFunction((id) => !!window.__432.getProject().tracks.find((t) => t.id === id).drums.slicer, drumsId, { timeout: 15000 });
  const sl = await page.evaluate((id) => window.__432.getProject().tracks.find((t) => t.id === id).drums.slicer, drumsId);
  ok('Slicer: drum loop loaded; transients detected', sl.markers.length >= 12 && sl.markers.length <= 16, `${sl.markers.length} slices`);
  ok('Slicer: loop tempo estimated', Math.abs(sl.sourceBpm - 120) < 0.5 && sl.bars === 2, `${sl.sourceBpm} BPM, ${sl.bars} bars`);
  // edit markers: auto equal 16, then move one by dragging on the waveform
  await page.click('button:has-text("16")');
  await page.waitForTimeout(150);
  const box = await page.locator('[data-testid=slicer-wave]').boundingBox();
  const m1 = await page.evaluate((id) => window.__432.getProject().tracks.find((t) => t.id === id).drums.slicer.markers[1], drumsId);
  const x1 = box.x + (m1 / 4) * box.width;
  await page.mouse.move(x1, box.y + 40); await page.mouse.down(); await page.mouse.move(x1 + 40, box.y + 40, { steps: 6 }); await page.mouse.up();
  const m1b = await page.evaluate((id) => window.__432.getProject().tracks.find((t) => t.id === id).drums.slicer.markers[1], drumsId);
  ok("Slicer: markers editable by dragging", m1b > m1 + 0.05, `${m1.toFixed(3)} → ${m1b.toFixed(3)} s`);
  await page.click('[data-testid=slice-transients]');
  await page.waitForTimeout(200);
  // map to pads
  await page.click('[data-testid=map-slices]');
  await page.waitForTimeout(300);
  const pads = await page.evaluate((id) => window.__432.getProject().tracks.find((t) => t.id === id).drums.pads.map((p) => ({ n: p.name, s: p.start, e: p.end, a: !!p.assetId, mt: p.matchTempo })), drumsId);
  const slicePads = pads.filter((p) => p.s != null);
  ok('Slices mapped to pads (kit kept)', slicePads.length >= 12 && pads.length === 8 + slicePads.length, `${pads.length} pads, ${slicePads.length} slices`);
  // build the pattern
  await page.click('[data-testid=slice-pattern]');
  await page.waitForTimeout(300);
  const pat = await page.evaluate((id) => { const p = window.__432.getProject(); return p.clips.filter((c) => c.trackId === id && c.type === 'drums' && /drum-loop/.test(c.name)).map((c) => ({ start: c.start, hits: c.steps.flat().filter((v) => v > 0).length, rows: c.steps.length })); }, drumsId);
  ok('Pattern built from slices (one clip per bar)', pat.length === 2 && pat.every((c) => c.hits >= 6 && c.rows === pads.length), JSON.stringify(pat));

  // tempo matching: demo is 90 BPM; the loop is 120 BPM → slices are stretched ×1.333, pitch kept
  const tm = await page.evaluate(async (id) => {
    const H = window.__432, p = H.getProject(), t = p.tracks.find((x) => x.id === id);
    const pad = t.drums.pads.find((x) => x.start != null);
    const k = t.drums.slicer.sourceBpm / p.bpm;
    const orig = await window.__432assets.getDecoded(pad.assetId);
    const r = await window.__432assets.getRendered(pad.assetId, { cents: 0, stretch: k, regions: [] });
    return { k, orig: orig.duration, rendered: r.duration };
  }, drumsId);
  ok('Tempo matching: slices follow project tempo (90 vs 120 BPM)', Math.abs(tm.rendered - tm.orig * tm.k) < 0.01, `${tm.orig.toFixed(3)} s × ${tm.k.toFixed(3)} = ${tm.rendered.toFixed(3)} s`);

  // independent pitch on a pad: duration kept, pitch moved
  await page.evaluate((id) => window.__432.ui.set({ selectedTrackId: id, editorTab: 'instrument' }), drumsId);
  const ip = await page.evaluate(async () => {
    const { getRendered, getDecoded } = window.__432assets;
    return { ok: true, getRendered: !!getRendered, getDecoded: !!getDecoded };
  });
  await pick(page, 'Load sample…', sineFile);
  await page.waitForFunction((id) => window.__432.getProject().tracks.find((t) => t.id === id).drums.pads.some((p) => p.name === 'sine-440-pad'), drumsId);
  const pitch = await page.evaluate(async (id) => {
    const H = window.__432;
    const pi = H.getProject().tracks.find((t) => t.id === id).drums.pads.findIndex((p) => p.name === 'sine-440-pad');
    H.commit((d) => { const p = d.tracks.find((t) => t.id === id).drums.pads[pi]; p.tuneCents = -31.77; });
    const pad = H.getProject().tracks.find((t) => t.id === id).drums.pads[pi];
    const b = await window.__432assets.getRendered(pad.assetId, { cents: -31.77, stretch: 1, regions: [] });
    const o = await window.__432assets.getDecoded(pad.assetId);
    const d = b.getChannelData(0), mid = Math.floor(b.length / 2);
    return { hz: window.__432dsp.yin(d.subarray(mid, mid + 4096), b.sampleRate).freq, len: b.length, olen: o.length };
  }, drumsId);
  ok('Pad pitch adjusts independently of length', Math.abs(pitch.hz - 432) < 0.6 && pitch.len === pitch.olen, `${pitch.hz.toFixed(2)} Hz, ${pitch.len} vs ${pitch.olen} samples`);
  ok('Pitch helper hooks present', ip.getRendered && ip.getDecoded);

  // editable start/end on a slice pad
  const se = await page.evaluate((id) => {
    const H = window.__432;
    H.commit((d) => { const p = d.tracks.find((t) => t.id === id).drums.pads.find((x) => x.start != null); p.end = p.start + 0.1; });
    const p = H.getProject().tracks.find((t) => t.id === id).drums.pads.find((x) => x.start != null);
    return +(p.end - p.start).toFixed(3);
  }, drumsId);
  ok('Pad start/end points editable', se === 0.1, `${se} s`);
  await page.evaluate(() => window.__432.C.autoSlice && window.__432.C.mapSlicesToPads(window.__432.getProject().tracks.find((t) => t.kind === 'drums').id));
  await page.waitForTimeout(200);

  // pad playback from computer keys (bank 2 = pads 9–16 with X) and from MIDI (C1 + n)
  const kp = await page.evaluate(async (id) => {
    const H = window.__432;
    H.ui.set({ selectedTrackId: id, typing: true, octave: 5 });
    const before = H.engine.liveVoiceCount();
    H.C.liveNoteOn(72, 0.9, 'keys'); // white key A at octave 5 → pad 9 (first slice)
    // the first note of a sample pad loads its audio first: wait for it (up to 3 s) rather than a fixed time
    for (let i = 0; i < 30 && H.engine.liveVoiceCount() === 0; i++) await new Promise((r) => setTimeout(r, 100));
    const live = H.engine.liveVoiceCount();
    H.C.liveNoteOff(72, 'keys');
    H.C.handleMidi({ type: 'on', note: 36 + 9, velocity: 1 }); // slice 2 by MIDI
    await new Promise((r) => setTimeout(r, 200));
    const midi = H.engine.liveVoiceCount();
    H.C.handleMidi({ type: 'off', note: 36 + 9, velocity: 0 });
    H.ui.set({ octave: 4 });
    return { before, live, midi };
  }, drumsId);
  ok('Pads play from computer keyboard and MIDI', kp.live >= 1 && kp.midi >= 1, JSON.stringify(kp));

  // MIDI bassline import through the top bar
  await page.evaluate(() => window.__432.ui.set({ playhead: 0 }));
  await pick(page, 'Add track', bassFile);
  await page.waitForFunction(() => window.__432.getProject().tracks.some((t) => t.name === 'Bassline'));
  const bass = await page.evaluate(() => { const p = window.__432.getProject(); const t = p.tracks.find((x) => x.name === 'Bassline'); const c = p.clips.find((x) => x.trackId === t.id); return { notes: c.notes.length, first: c.notes[0].pitch }; });
  ok('MIDI bassline imported', bass.notes === 8 && bass.first === 33, JSON.stringify(bass));
  await page.evaluate(() => { const H = window.__432, p = H.getProject(); const t = p.tracks.find((x) => x.name === 'Bassline'); H.commit((d) => { const tt = d.tracks.find((x) => x.id === t.id); tt.synth = { ...tt.synth, preset: 'Deep Bass', wave: 'sawtooth', cutoff: 600 }; }); });

  // everything together: play from the slice pattern and render an export
  const together = await page.evaluate(async (id) => {
    const H = window.__432, p = H.getProject();
    const sc = p.clips.find((c) => c.trackId === id && /drum-loop/.test(c.name));
    H.engine.stop(sc.start); H.ui.set({ playhead: sc.start });
    await H.C.togglePlay();
    await new Promise((r) => setTimeout(r, 1500));
    const v = H.engine.activeVoiceCount();
    const b = new Float32Array(H.engine.analyser.fftSize); H.engine.analyser.getFloatTimeDomainData(b);
    let s = 0; for (const x of b) s += x * x;
    H.C.stopTransport();
    // export a window covering slices + bass
    const buf = await H.renderProject(H.getProject(), { from: sc.start, to: sc.start + 8, tail: 0.5 });
    const d = buf.getChannelData(0); let pk = 0, e = 0; for (const x of d) { pk = Math.max(pk, Math.abs(x)); e += x * x; }
    return { voices: v, rms: Math.sqrt(s / b.length), exportPeak: pk, exportRms: Math.sqrt(e / d.length) };
  }, drumsId);
  ok('Slices + pattern + bassline + demo play together (live)', together.voices > 0 && together.rms > 0.01, `voices ${together.voices}, rms ${together.rms.toFixed(3)}`);
  ok('…and render together in export', together.exportPeak > 0.1 && together.exportRms > 0.01, `peak ${together.exportPeak.toFixed(2)}, rms ${together.exportRms.toFixed(3)}`);

  // audio clip tempo matching (import loop as an audio clip, warp it)
  await page.evaluate(() => { const H = window.__432; const a = H.getProject().tracks.find((t) => t.kind === 'audio'); H.ui.set({ selectedTrackId: a.id, playhead: 32 }); });
  await pick(page, 'Add track', loopFile);
  await page.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'audio' && c.name === 'drum-loop-120' && c.start === 32));
  await page.click('[data-testid=warp]');
  await page.waitForTimeout(300);
  const warp = await page.evaluate(async () => {
    const H = window.__432, p = H.getProject(); const c = p.clips.find((x) => x.type === 'audio' && x.name === 'drum-loop-120' && x.start === 32);
    const r = await window.__432assets.getRendered(c.assetId, { cents: 0, stretch: c.sourceBpm / p.bpm, regions: [] });
    const asset = await H.idb.getAsset(c.assetId);
    return { warp: c.warp, src: c.sourceBpm, lengthBeats: c.length, rendered: r.duration, origBytes: asset.blob.size };
  });
  ok('Audio clip tempo-matched (2 bars at 120 → 2 bars at 90)', warp.warp && Math.abs(warp.lengthBeats - 8) < 0.01 && Math.abs(warp.rendered - 4 * 120 / 90) < 0.01, JSON.stringify(warp));
  ok('Originals kept byte-for-byte', warp.origBytes === fs.statSync(loopFile).size, `${warp.origBytes} bytes`);
  await page.screenshot({ path: path.join(outDir, 'stage2.png') });
  ok('Stage 2: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
};
