// Stage 5 checkpoint: 8-bar loop → arrangement with sections, automated transition, mix, groove, kits,
// sample-pack import, demos, and reopen with every edit intact.
const { stages, open, ok, wavBuf, sine, outDir, path, fs } = require('../stages.cjs');
const { zipSync, strToU8 } = require('fflate');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[5] = async (browser) => {
  const { page, errors } = await open(browser);
  page.on('dialog', (d) => d.accept());

  // ---------------- 8-bar loop in an empty project
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0 && window.__432.getProject().tracks.length > 0);
  await H(page, () => {
    const { C, commit, getProject } = window.__432;
    commit((d) => { d.tracks = []; d.bpm = 100; });
    const dr = C.newProject ? null : null; void dr;
  });
  // tracks via UI
  await page.click('[data-testid=add-synth]'); // bass
  await page.click('[data-testid=add-synth]'); // keys
  await page.click('text=+ Drums');
  const ids = await H(page, () => {
    const { commit, getProject } = window.__432;
    const p = getProject();
    const [bass, keys, drums] = p.tracks;
    const n = (pitch, start, length, velocity = 100) => ({ id: Math.random().toString(36).slice(2), pitch, start, length, velocity });
    commit((d) => {
      d.tracks[0].name = 'Bass'; d.tracks[1].name = 'Keys'; d.tracks[2].name = 'Drums';
      const bassNotes = [], keyNotes = [];
      for (let bar = 0; bar < 8; bar++) { bassNotes.push(n(45 - (bar % 2) * 5, bar * 4, 1.5), n(45, bar * 4 + 2, 1)); for (const p of [57, 60, 64]) keyNotes.push(n(p, bar * 4, 3.5, 80)); }
      d.clips.push({ id: 'c-bass', type: 'midi', trackId: bass.id, name: 'Bass', start: 0, length: 32, notes: bassNotes });
      d.clips.push({ id: 'c-keys', type: 'midi', trackId: keys.id, name: 'Keys', start: 0, length: 32, notes: keyNotes });
      const steps = Array.from({ length: 8 }, () => new Array(16).fill(0)); steps[0] = [1,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0]; steps[1] = [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0]; steps[3] = Array.from({ length: 16 }, (_, i) => (i % 2 ? 0.5 : 0.8));
      d.clips.push({ id: 'c-drums', type: 'drums', trackId: drums.id, name: 'Beat', start: 0, length: 32, steps, patternOffset: 0 });
      d.loop = { enabled: true, start: 0, end: 32 };
    });
    return { bass: bass.id, keys: keys.id, drums: drums.id };
  });
  ok('8-bar loop built (bass, keys, drums)', (await H(page, () => window.__432.getProject().clips.length)) === 3);

  // ---------------- sections from the loop, duplicate, rename, reorder (UI)
  await page.click('[data-testid=add-section]');
  await page.waitForSelector('[data-testid="section-Section 1"]');
  await page.hover('[data-testid="section-Section 1"]');
  await page.click('[data-testid="section-Section 1"] [data-testid=sec-dup]');
  await page.waitForSelector('[data-testid="section-Section 2"]');
  let p = await H(page, () => window.__432.getProject());
  ok('Duplicate section copies its contents after it', p.clips.length === 6 && p.sections.length === 2 && p.clips.filter((c) => c.start === 32).length === 3,
    `${p.clips.length} clips, sections ${p.sections.map((s) => s.name + '@' + s.start).join(', ')}`);
  // rename via dialog and make the copy different (Chorus = transposed keys)
  await page.click('text=☰');
  await page.locator('[data-testid=sections-table] input[type=text]').nth(0).fill('Verse');
  await page.locator('[data-testid=sections-table] input[type=text]').nth(1).fill('Chorus');
  await page.keyboard.press('Escape');
  await H(page, () => window.__432.commit((d) => { const k = d.clips.find((c) => c.type === 'midi' && c.start === 32 && c.name === 'Keys'); k.notes.forEach((n) => { n.pitch += 5; }); }));
  // add an 8-bar Intro by duplicating Verse and dragging the copy in front of everything
  await page.hover('[data-testid="section-Verse"]');
  await page.click('[data-testid="section-Verse"] [data-testid=sec-dup]');
  await page.waitForSelector('[data-testid="section-Verse 2"]');
  await page.locator('[data-testid="section-Verse 2"] .secname').dblclick().catch(() => {});
  await H(page, () => { const s = window.__432.getProject().sections.find((x) => x.name.startsWith('Verse 2')); window.__432.C.updateSection(s.id, { name: 'Intro' }); });
  const intro = await page.locator('[data-testid="section-Intro"]').boundingBox();
  const verse = await page.locator('[data-testid="section-Verse"]').boundingBox();
  await page.mouse.move(intro.x + 30, intro.y + intro.height / 2);
  await page.mouse.down();
  await page.mouse.move(verse.x + 20, intro.y + intro.height / 2, { steps: 12 });
  await page.mouse.move(verse.x + 5, intro.y + intro.height / 2, { steps: 4 });
  await page.mouse.up();
  await sleep(200);
  p = await H(page, () => window.__432.getProject());
  const order = [...p.sections].sort((a, b) => a.start - b.start).map((s) => `${s.name}@${s.start}`).join(' → ');
  const chorusKeys = p.clips.find((c) => c.type === 'midi' && c.name === 'Keys' && c.notes[0].pitch === 62);
  const chorus = p.sections.find((s) => s.name === 'Chorus');
  ok('Drag-reorder sections moves their clips with them', order === 'Intro@0 → Verse@32 → Chorus@64' && chorusKeys?.start === 64, order);
  ok('Arrangement is 24 bars from an 8-bar loop', p.clips.reduce((m, c) => Math.max(m, c.start + c.length), 0) === 96 && p.clips.length === 9);

  // ---------------- automate a transition (UI lane + points), check playback and export follow it
  await page.selectOption(`[data-testid="auto-add-Keys"]`, 'volume');
  await page.waitForSelector('[data-testid=auto-Keys-volume]');
  await page.locator('[data-testid=auto-Keys-volume] svg').scrollIntoViewIfNeeded();
  await H(page, () => { document.querySelector('[data-testid=arrangement]').scrollLeft = 0; });
  const lane = await page.locator('[data-testid=auto-Keys-volume] svg').boundingBox();
  const ppb = await H(page, () => window.__432.ui.get().pxPerBeat);
  // Intro: fade the keys in from silence (beat 0 → 30), sit at full through Verse
  await page.mouse.click(lane.x + 0 * ppb + 2, lane.y + lane.height - 3);
  await page.mouse.click(lane.x + 30 * ppb, lane.y + 6);
  p = await H(page, () => window.__432.getProject());
  let lanePts = p.tracks.find((t) => t.name === 'Keys').automation[0].points;
  ok('Automation points added by clicking the lane', lanePts.length === 2 && lanePts[0].value < 0.1 && lanePts[1].value > 1.2, JSON.stringify(lanePts.map((x) => [+x.beat.toFixed(2), +x.value.toFixed(2)])));
  // drag second point to beat 28
  const pt = page.locator('[data-testid=auto-Keys-volume] [data-testid=auto-point]').nth(1);
  const pb = await pt.boundingBox();
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down();
  await page.mouse.move(lane.x + 28 * ppb, lane.y + 10, { steps: 6 }); await page.mouse.up();
  lanePts = (await H(page, () => window.__432.getProject())).tracks.find((t) => t.name === 'Keys').automation[0].points;
  ok('Automation point drag moves it', lanePts.length === 2 && Math.abs(lanePts[1].beat - 28) < 0.3, JSON.stringify(lanePts.map((x) => [+x.beat.toFixed(2), +x.value.toFixed(2)])));
  // set exact values for measurement
  await H(page, () => { const { C, getProject } = window.__432; const t = getProject().tracks.find((x) => x.name === 'Keys'); C.setAutomationPoints(t.id, t.automation[0].id, (pts) => { pts.length = 0; pts.push({ beat: 0, value: 0 }, { beat: 28, value: 1 }); }); });
  // live playback: the channel gain follows the ramp
  await H(page, () => { window.__432.commit((d) => { d.loop.enabled = false; }); window.__432.seekForTest(12); });
  await page.click('[data-testid=play]');
  await sleep(600);
  const live = await H(page, () => { const e = window.__432.engine; const t = window.__432.getProject().tracks.find((x) => x.name === 'Keys'); return { beat: e.currentBeat(), g: e.mixer.get(t.id).vol.gain.value }; });
  await page.click('[data-testid=stop]');
  ok('Playback follows volume automation', Math.abs(live.g - live.beat / 28) < 0.06, `beat ${live.beat.toFixed(2)} gain ${live.g.toFixed(3)} expected ${(live.beat / 28).toFixed(3)}`);
  // after moving the Intro section, the automation moves with it
  await H(page, () => { const { C, getProject } = window.__432; C.reorderSectionsTo(['Verse', 'Intro', 'Chorus'].map((n) => getProject().sections.find((s) => s.name === n).id)); });
  p = await H(page, () => window.__432.getProject());
  lanePts = p.tracks.find((t) => t.name === 'Keys').automation[0].points;
  const introNow = p.sections.find((s) => s.name === 'Intro');
  const vAt = (b) => { const ps = lanePts; if (b <= ps[0].beat) return ps[0].value; for (let i = 1; i < ps.length; i++) if (b <= ps[i].beat) return ps[i - 1].value + (ps[i].value - ps[i - 1].value) * (b - ps[i - 1].beat) / (ps[i].beat - ps[i - 1].beat || 1); return ps[ps.length - 1].value; };
  ok('Automation follows its section when sections move', introNow.start === 32 && Math.abs(vAt(32) - 0) < 0.02 && Math.abs(vAt(46) - 0.5) < 0.02 && Math.abs(vAt(10) - 1) < 0.02,
    `Intro@${introNow.start}: v(32)=${vAt(32).toFixed(2)} v(46)=${vAt(46).toFixed(2)} v(10)=${vAt(10).toFixed(2)}`);
  await H(page, () => { const { C, getProject } = window.__432; C.reorderSectionsTo(['Intro', 'Verse', 'Chorus'].map((n) => getProject().sections.find((s) => s.name === n).id)); });
  // export follows automation: keys alone, RMS of beat 2-4 ≪ beat 24-26
  const exp = await H(page, async () => {
    const { renderProject, getProject, beatsToSec } = window.__432;
    const p0 = getProject();
    const p = { ...p0, tracks: p0.tracks.map((t) => ({ ...t, solo: t.name === 'Keys' })) };
    const buf = await renderProject(p, { from: 0, to: 32 });
    const rmsAt = (b0, b1) => { const d = buf.getChannelData(0); const a = Math.floor(beatsToSec(b0, p.bpm) * buf.sampleRate), z = Math.floor(beatsToSec(b1, p.bpm) * buf.sampleRate); let s = 0; for (let i = a; i < z; i++) s += d[i] * d[i]; return Math.sqrt(s / (z - a)); };
    return { early: rmsAt(1, 3), late: rmsAt(24, 26) };
  });
  ok('WAV export applies the automation', exp.late > 0.01 && exp.early < exp.late * 0.25, `early ${exp.early.toFixed(4)} late ${exp.late.toFixed(4)}`);

  // ---------------- mix in the Mixer tab
  await page.click('[data-testid=tab-mixer]');
  await page.waitForSelector('[data-testid=mixer]');
  const strip = (n) => page.locator(`[data-testid="strip-${n}"]`);
  await strip('Bass').locator('[data-testid=eq-low]').fill('4');
  await strip('Drums').locator('[data-testid=comp-on]').check();
  await strip('Drums').locator('[data-testid=comp-thr]').fill('-24');
  await strip('Drums').locator('[data-testid=comp-makeup]').fill('5');
  await strip('Keys').locator('[data-testid=send-rev]').fill('0.45');
  await strip('Keys').locator('[data-testid=send-del]').fill('0.3');
  await strip('Keys').locator('[data-testid=pan]').fill('-0.3');
  await page.selectOption('[data-testid=delay-time]', '0.75');
  p = await H(page, () => window.__432.getProject());
  const fx = Object.fromEntries(p.tracks.map((t) => [t.name, t.fx]));
  ok('Mixer edits stored (EQ, compressor, sends, pan, delay time)', fx.Bass.eq.low === 4 && fx.Drums.comp.on && fx.Drums.comp.threshold === -24 && fx.Keys.sendReverb === 0.45 && fx.Keys.sendDelay === 0.3 && p.tracks.find((t) => t.name === 'Keys').pan === -0.3 && p.master.delayBeats === 0.75);
  const ch = await H(page, () => { const e = window.__432.engine; const t = window.__432.getProject().tracks.find((x) => x.name === 'Drums'); const c = e.mixer.get(t.id); return { wet: c.compWet.gain.value, thr: c.comp.threshold.value }; });
  ok('Compressor engaged in the audio graph', ch.wet > 0.9 && ch.thr === -24, JSON.stringify(ch));
  // meters while playing
  await H(page, () => window.__432.seekForTest(34));
  await page.click('[data-testid=play]');
  let peakSeen = { bass: 0, master: 0 };
  for (let i = 0; i < 10; i++) {
    await sleep(80);
    const lv = await page.evaluate(() => ({ bass: +document.querySelector('[data-testid="meter-Bass"]').dataset.level, master: +document.querySelector('[data-testid="meter-master"]').dataset.level }));
    peakSeen = { bass: Math.max(peakSeen.bass, lv.bass), master: Math.max(peakSeen.master, lv.master) };
  }
  ok('Channel and master meters move during playback', peakSeen.bass > 0.01 && peakSeen.master > 0.01, `bass ${peakSeen.bass.toFixed(3)} master ${peakSeen.master.toFixed(3)}`);
  // drive the master into clipping → CLIP indicator, limiter catches it
  await page.locator('[data-testid=master-vol]').fill('1.2');
  ok('Automated fader is locked to its lane in the mixer', await strip('Keys').locator('[data-testid=fader]').isDisabled());
  for (const n of ['Bass', 'Drums']) await strip(n).locator('[data-testid=fader]').fill('1.5');
  await H(page, () => window.__432.C.setTrackFx(window.__432.getProject().tracks.find((t) => t.name === 'Bass').id, (f) => { f.eq.low = 15; }));
  let clipOn = false;
  for (let i = 0; i < 20 && !clipOn; i++) { await sleep(100); clipOn = await page.locator('[data-testid=clip-led].on').count() > 0; }
  const outPeak = await H(page, () => { const e = window.__432.engine; const b = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); });
  ok('Clip indicator lights when the mix overloads; limiter holds the output', clipOn && outPeak <= 1.05, `clip ${clipOn}, output peak ${outPeak.toFixed(3)}`);
  await page.click('[data-testid=stop]');
  await page.locator('[data-testid=master-vol]').fill('0.8');
  await sleep(3500); // let the reverb/delay tails of the overload die away
  await page.click('[data-testid=clip-led]');
  await sleep(300);
  ok('Clip indicator resets on click', (await page.locator('[data-testid=clip-led].on').count()) === 0);
  // put the mix back to sane levels
  await page.locator('[data-testid=master-vol]').fill('0.8');
  for (const n of ['Bass', 'Drums']) await strip(n).locator('[data-testid=fader]').fill('0.8');
  await H(page, () => window.__432.C.setTrackFx(window.__432.getProject().tracks.find((t) => t.name === 'Bass').id, (f) => { f.eq.low = 4; }));
  // export includes effect tails (reverb + delay after the last note)
  const tail = await H(page, async () => {
    const { renderProject, getProject, beatsToSec } = window.__432;
    const p0 = getProject();
    const p = { ...p0, tracks: p0.tracks.map((t) => ({ ...t, solo: t.name === 'Keys' })) };
    const buf = await renderProject(p, { from: 32, to: 36 });
    const end = beatsToSec(4, p.bpm), d = buf.getChannelData(0);
    let s = 0, n = 0; for (let i = Math.floor((end + 0.9) * buf.sampleRate); i < Math.floor((end + 1.4) * buf.sampleRate); i++) { s += d[i] * d[i]; n++; }
    return { seconds: buf.duration - end, rms: Math.sqrt(s / n) };
  });
  ok('Export renders the reverb/delay tail after the last beat', tail.seconds >= 2.5 && tail.rms > 1e-4, `tail ${tail.seconds.toFixed(2)} s, rms 0.9–1.4 s after end ${tail.rms.toExponential(2)}`);
  // processed vs dry stem of the keys
  const stems = await H(page, async () => {
    const { renderProject, getProject, beatsToSec } = window.__432;
    const p = getProject(); const k = p.tracks.find((t) => t.name === 'Keys');
    const e = (b) => { const d = b.getChannelData(0), a = Math.floor((beatsToSec(4, p.bpm) + 1) * b.sampleRate); let s = 0; for (let i = a; i < a + 22050; i++) s += d[i] * d[i]; return Math.sqrt(s / 22050); };
    const dry = await renderProject(p, { from: 32, to: 36, stem: { trackId: k.id, mode: 'dry' } });
    const wet = await renderProject(p, { from: 32, to: 36, stem: { trackId: k.id, mode: 'processed' } });
    return { dryTail: e(dry), wetTail: e(wet), len: [dry.length, wet.length] };
  });
  ok('Dry stem has no shared-FX tail; processed stem carries its reverb/delay share', stems.wetTail > stems.dryTail * 5 && stems.len[0] === stems.len[1], `dry ${stems.dryTail.toExponential(2)} wet ${stems.wetTail.toExponential(2)}`);

  // ---------------- groove: swing, quantise, nudge, velocity
  await H(page, () => window.__432.ui.set({ selectedClipIds: ['c-keys'], editorTab: 'clip' }));
  await page.waitForSelector('[data-testid=swing]');
  await page.locator('[data-testid=swing]').fill('0.6');
  await H(page, () => window.__432.commit((d) => { const c = d.clips.find((x) => x.id === 'c-keys'); c.notes.push({ id: 'off16', pitch: 72, start: 0.27, length: 0.2, velocity: 90 }, { id: 'late', pitch: 74, start: 1.07, length: 0.2, velocity: 90 }); }));
  await page.selectOption('[data-testid=q-strength]', '0.5');
  await H(page, () => window.__432.ui.set({ selectedNoteIds: ['late'] }));
  await page.click('[data-testid=quantize]');
  await page.click('[data-testid=nudge-r]');
  await page.locator('[data-testid=note-velocity]').fill('40');
  p = await H(page, () => window.__432.getProject());
  const keysClip = p.clips.find((c) => c.id === 'c-keys');
  const late = keysClip.notes.find((n) => n.id === 'late');
  const spbSec = 60 / p.bpm;
  ok('Quantise (50%), nudge (+5 ms) and velocity edit', Math.abs(late.start - (1.035 + 0.005 / spbSec)) < 0.002 && late.velocity === 40, `start ${late.start.toFixed(4)} vel ${late.velocity}`);
  const sw = await H(page, () => { const ev = window.__432.engine && null; void ev; return null; });
  void sw;
  ok('Swing stored on the clip', keysClip.swing === 0.6);

  // ---------------- kits and sample pack
  await H(page, () => window.__432.ui.set({ selectedTrackId: window.__432.getProject().tracks.find((t) => t.name === 'Drums').id, editorTab: 'instrument', selectedClipIds: [] }));
  await page.waitForSelector('[data-testid=kit-select]');
  const kitRms = {};
  for (const kit of ['Acoustic', 'Hand Percussion']) {
    await page.selectOption('[data-testid=kit-select]', kit);
    const r = await H(page, async (kit) => {
      const { getProject, renderProject } = window.__432;
      const p0 = getProject(); const t = p0.tracks.find((x) => x.name === 'Drums');
      const steps = Array.from({ length: t.drums.pads.length }, (_, i) => Array.from({ length: 16 }, (_, s) => (s === i * 2 ? 1 : 0)));
      const p = { ...p0, tracks: [{ ...t, fx: { ...t.fx, comp: { ...t.fx.comp, on: false } } }], clips: [{ id: 'k', type: 'drums', trackId: t.id, name: 'k', start: 0, length: 4, steps, patternOffset: 0 }], sections: [] };
      const buf = await renderProject(p, { tail: 0.5 });
      const d = buf.getChannelData(0), per = [];
      for (let i = 0; i < 8; i++) { const a = Math.floor(i * 0.5 * 60 / p.bpm * buf.sampleRate); let s = 0; for (let j = a; j < a + 2000; j++) s += d[j] * d[j]; per.push(Math.sqrt(s / 2000)); }
      return { pads: t.drums.pads.map((x) => x.name), per };
    }, kit);
    kitRms[kit] = r;
    ok(`${kit} kit: 8 synthesized pads all sound`, r.per.every((x) => x > 0.003), `${r.pads.join(', ')} · min rms ${Math.min(...r.per).toFixed(4)}`);
  }
  const prov = await page.locator('[data-testid=kit-provenance]').innerText();
  ok('Kit provenance shown', /Hand Percussion · synthesized/.test(prov), prov);
  // sample pack zip (original recordings stand-in): pitched conga recorded at A = 440
  const congaF = 440 * Math.pow(2, (64 - 69) / 12);
  const conga = Float32Array.from({ length: 22050 }, (_, i) => 0.6 * Math.exp(-i / 4000) * Math.sin(2 * Math.PI * congaF * i / 44100));
  const shaker = Float32Array.from({ length: 8000 }, (_, i) => 0.3 * Math.exp(-i / 1500) * (Math.sin(i * 1.7) * Math.sin(i * 0.31)));
  const pack = zipSync({
    'Zanzibar Test/pack.json': strToU8(JSON.stringify({ format: '432studio-pack', name: 'Zanzibar Test', author: 'Test author', provenance: 'original', license: 'CC BY 4.0',
      pads: [{ file: 'conga.wav', name: 'Conga', pitched: true, rootNote: 64, sourceTuning: '440' }, { file: 'shaker.wav', name: 'Shaker', pitched: false }, { file: 'missing.wav' }] })),
    'Zanzibar Test/conga.wav': new Uint8Array(wavBuf(conga)), 'Zanzibar Test/shaker.wav': new Uint8Array(wavBuf(shaker)),
  });
  const packFile = path.join(outDir, 'zanzibar-test-pack.zip');
  fs.writeFileSync(packFile, Buffer.from(pack));
  await page.locator('button:has-text("Load sample pack…") + input[type=file]').setInputFiles(packFile);
  await page.waitForFunction(() => window.__432.getProject().tracks.find((t) => t.name === 'Drums').drums.kit?.name === 'Zanzibar Test', null, { timeout: 10000 });
  const packed = await H(page, async () => {
    const { getProject, renderProject } = window.__432;
    const p0 = getProject(); const t = p0.tracks.find((x) => x.name === 'Drums');
    const steps = Array.from({ length: t.drums.pads.length }, (_, i) => Array.from({ length: 16 }, (_, s) => (i === 0 && s === 0 ? 1 : 0)));
    const p = { ...p0, tracks: [{ ...t, fx: { ...t.fx, comp: { ...t.fx.comp, on: false } } }], clips: [{ id: 'k', type: 'drums', trackId: t.id, name: 'k', start: 0, length: 4, steps, patternOffset: 0 }], sections: [] };
    const buf = await renderProject(p, { tail: 0.2 });
    const hz = window.__432dsp.yin(buf.getChannelData(0).slice(2000, 2000 + 4096), buf.sampleRate).freq;
    return { pads: t.drums.pads.slice(0, 3).map((x) => `${x.name}:${x.voice}`), kit: t.drums.kit, hz };
  });
  const want = 432 * Math.pow(2, (64 - 69) / 12);
  ok('Sample pack imports onto pads with provenance; 440-tuned pitched pad plays on the 432 grid', packed.pads[0] === 'Conga:sample' && packed.pads[1] === 'Shaker:sample' && packed.kit.provenance === 'original' && Math.abs(1200 * Math.log2(packed.hz / want)) < 5,
    `${packed.pads.join(', ')} · ${packed.kit.license} · conga ${packed.hz.toFixed(2)} Hz (want ${want.toFixed(2)})`);
  ok('Missing pack file reported, not fatal', await page.locator('.toast:has-text("missing.wav")').count() > 0);

  // ---------------- reopen with every edit intact
  await H(page, () => window.__432.saveNow());
  const before = await H(page, () => JSON.stringify((({ updatedAt, ...r }) => r)(window.__432.getProject())));
  await page.reload();
  await page.waitForFunction(() => window.__432?.getProject()?.sections?.length === 3);
  const after = await H(page, () => JSON.stringify((({ updatedAt, ...r }) => r)(window.__432.getProject())));
  ok('Reload: sections, automation, mixer, groove and kit all intact', before === after, `${before.length} chars`);
  const reMix = await H(page, () => { const e = window.__432.engine; const t = window.__432.getProject().tracks.find((x) => x.name === 'Drums'); const c = e.mixer.get(t.id); return { thr: c.comp.threshold.value, wet: c.compWet.gain.value }; });
  ok('Reload: mixer graph rebuilt from the project', reMix.thr === -24 && reMix.wet > 0.9, JSON.stringify(reMix));
  await page.screenshot({ path: path.join(outDir, 'stage5-arrangement.png') });

  // ---------------- demos
  for (const name of ['Spice Route', 'Chop Shop', 'Late Night', 'Golden Hour']) {
    await page.click('[data-testid=project-menu]'); await page.hover('[data-testid=menu-demos]');
    await page.click(`[data-testid="demo-${name}"]`);
    await page.waitForFunction((n) => window.__432.getProject().name.includes(n), name, { timeout: 20000 });
    const r = await H(page, async () => {
      const { renderProject, getProject } = window.__432;
      const p = getProject();
      const buf = await renderProject(p, { from: 0, to: 8, tail: 0.5 });
      const d = buf.getChannelData(0); let s = 0, pk = 0; for (let i = 0; i < d.length; i++) { s += d[i] * d[i]; pk = Math.max(pk, Math.abs(d[i])); }
      return { rms: Math.sqrt(s / d.length), pk, tracks: p.tracks.length, sections: p.sections.length, lanes: p.tracks.reduce((n, t) => n + (t.automation?.length ?? 0), 0) };
    });
    ok(`Demo “${name}” opens and renders`, r.rms > 0.01 && r.pk <= 1, `rms ${r.rms.toFixed(3)} peak ${r.pk.toFixed(2)} · ${r.tracks} tracks · ${r.sections} sections · ${r.lanes} lanes`);
  }
  await H(page, () => window.__432.ui.set({ editorTab: 'mixer' }));
  await page.click('[data-testid=play]'); await sleep(900);
  await page.screenshot({ path: path.join(outDir, 'stage5-mixer.png') });
  await page.click('[data-testid=stop]');
  ok('No page errors during Stage 5', errors.length === 0, errors.slice(0, 3).join(' | '));
};
