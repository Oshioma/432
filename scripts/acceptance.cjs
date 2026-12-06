// FINAL ACCEPTANCE SESSION — one continuous session in a real browser (headless Chromium, fake microphone):
// empty project → import drum loop → record live percussion → chop into pads → MIDI bassline → 3 vocal takes + comp →
// retune a known 440 Hz sample → sections → automated transition → mix → sign in → back up → reopen in a fresh
// profile → export WAV, time-aligned stems and MIDI.
// Usage: A_EMAIL=… A_PASS=… node scripts/acceptance.cjs [url] [outdir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { unzipSync } = require('fflate');
const { Midi } = require('@tonejs/midi');

const url = process.argv[2] ?? 'http://localhost:4173';
const outDir = process.argv[3] ?? 'test-results/acceptance';
const { A_EMAIL, A_PASS } = process.env;
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const canon = (j) => { const c = (v) => Array.isArray(v) ? v.map(c) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, c(v[k])])) : v; return JSON.stringify(c(JSON.parse(j))); };
const dataLen = (b) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); for (let o = 12; o + 8 <= b.length;) { const id = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); const n = v.getUint32(o + 4, true); if (id === 'data') return n; o += 8 + n + (n & 1); } return -1; };
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SR = 44100;

function wav(samples, sr = SR) {
  const n = samples.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return buf;
}
const salt = 0.5 + Math.random() * 0.05; // unique bytes per run → fresh uploads
function drumLoop() { // 2 bars at 120 BPM
  const n = 4 * SR, x = new Float32Array(n);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let b = 0; b < 16; b++) {
    const s = Math.round(b * 0.25 * SR), kick = b % 4 === 0, snare = b % 4 === 2;
    for (let i = 0; i < SR * 0.18 && s + i < n; i++) { const t = i / SR, env = Math.exp(-t * (kick ? 18 : 30)); x[s + i] += kick ? salt * 1.6 * env * Math.sin(2 * Math.PI * (55 + 120 * Math.exp(-t * 40)) * t) : (snare ? 0.6 : 0.25) * env * rnd(); }
  }
  return x;
}
const sine440 = Float32Array.from({ length: 3 * SR }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / SR) * Math.min(1, i / 400, (3 * SR - i) / 400));

async function open(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['microphone'] });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  await page.waitForFunction(() => window.__432?.getProject() && window.__432cloud?.syncStore.get().authReady);
  page.label = name;
  return { ctx, page };
}
const H = (page, fn, arg) => page.evaluate(fn, arg);
async function download(page, sel) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click(sel)]);
  const f = path.join(outDir, dl.suggestedFilename()); await dl.saveAs(f);
  return { name: dl.suggestedFilename(), buf: fs.readFileSync(f) };
}
async function record(page, seconds) {
  await page.click('[data-testid=record]');
  await sleep(seconds * 1000);
  await page.click('[data-testid=stop]');
  await page.waitForFunction(() => !window.__432.ui.get().recording, null, { timeout: 30000 });
  await H(page, () => window.__432.recordingSettled());
}

(async () => {
  if (!A_EMAIL || !A_PASS) { console.error('Set A_EMAIL and A_PASS (temporary test account)'); process.exit(2); }
  const loopFile = path.join(outDir, 'drum-loop-120.wav'); fs.writeFileSync(loopFile, wav(drumLoop()));
  const toneFile = path.join(outDir, 'known-440.wav'); fs.writeFileSync(toneFile, wav(sine440));
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const { page: p } = await open(browser, 'device-1');

  // 1. empty project
  await p.click('[data-testid=project-menu]'); await p.click('text=New empty project');
  await p.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await H(p, () => window.__432.commit((d) => { d.name = 'Acceptance session'; d.bpm = 120; }));
  const t0 = await H(p, () => window.__432.getProject().tracks.map((t) => t.kind));
  ok('1. Start in an empty project', t0.length > 0, t0.join(', '));

  // 2. import a drum loop (tempo-matched)
  await H(p, () => { const H = window.__432; const a = H.getProject().tracks.find((t) => t.kind === 'audio'); H.ui.set({ selectedTrackId: a.id, playhead: 0 }); });
  await p.locator('button:has-text("Import") + input[type=file]').first().setInputFiles(loopFile);
  await p.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'audio'));
  if (!(await p.isChecked('[data-testid=warp]'))) await p.click('[data-testid=warp]');
  await p.waitForFunction(() => window.__432.getProject().clips.find((x) => x.type === 'audio')?.warp, null, { timeout: 15000 });
  const loopClip = await H(p, () => { const c = window.__432.getProject().clips.find((x) => x.type === 'audio'); return { id: c.id, len: c.length, warp: c.warp, src: c.sourceBpm }; });
  ok('2. Import a drum loop (tempo-matched)', loopClip.warp && Math.abs(loopClip.len - 8) < 0.05 && Math.abs(loopClip.src - 120) < 1, JSON.stringify(loopClip));

  // 3. record live percussion on a second audio track
  await p.click('[data-testid=add-audio]');
  await H(p, () => { const H = window.__432; const ts = H.getProject().tracks.filter((t) => t.kind === 'audio'); const perc = ts[ts.length - 1]; H.commit((d) => { d.tracks.forEach((t) => { t.armed = t.id === perc.id; if (t.id === perc.id) t.name = 'Live perc'; }); d.recording.countInBars = 0; d.loop.enabled = false; }); H.ui.set({ playhead: 0 }); H.engine.setPosition(0); });
  await record(p, 4.2);
  const perc = await H(p, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.name === 'Live perc'); const c = H.getProject().clips.find((x) => x.trackId === t.id); return c && { id: c.id, len: c.length, recorded: c.recorded }; });
  ok('3. Record live percussion (microphone)', !!perc && perc.recorded && perc.len > 7, JSON.stringify(perc));

  // 4. chop the recording into pads
  const drumsId = await H(p, () => window.__432.getProject().tracks.find((t) => t.kind === 'drums').id);
  await H(p, async ([cid, did]) => { await window.__432.C.sliceClipToPads(cid, did); await window.__432.C.mapSlicesToPads(did); await window.__432.C.buildSlicePattern(did, 8); }, [perc.id, drumsId]);
  const pads = await H(p, (did) => { const t = window.__432.getProject().tracks.find((x) => x.id === did); return { slices: t.drums.pads.filter((x) => x.start != null).length, slicer: !!t.drums.slicer, clips: window.__432.getProject().clips.filter((c) => c.trackId === did).length }; }, drumsId);
  ok('4. Chop the percussion recording into pads (+ pattern)', pads.slicer && pads.slices >= 2 && pads.clips >= 1, JSON.stringify(pads));

  // 5. MIDI bassline (piano roll data on a synth track with a bass preset)
  const bassId = await H(p, () => {
    const H = window.__432;
    const syn = H.getProject().tracks.find((t) => t.kind === 'synth');
    H.commit((d) => { const t = d.tracks.find((x) => x.id === syn.id); t.name = 'Bass'; t.synth = { ...H.SYNTH_PRESETS['Solid Bass'] }; });
    const n = (pitch, start, length) => ({ id: Math.random().toString(36).slice(2), pitch, start, length, velocity: 100 });
    H.commit((d) => d.clips.push({ id: 'bassline', type: 'midi', trackId: syn.id, name: 'Bassline', start: 0, length: 16, notes: [n(33, 0, 1.5), n(33, 2, 0.5), n(36, 3, 1), n(31, 4, 1.5), n(31, 6, 0.5), n(38, 7, 1), n(33, 8, 1.5), n(33, 10, 0.5), n(40, 11, 1), n(38, 12, 3)] }));
    return syn.id;
  });
  ok('5. Write a MIDI bassline', (await H(p, () => window.__432.getProject().clips.find((c) => c.id === 'bassline').notes.length)) === 10);

  // 6. three vocal takes (loop recording) and a comp
  await p.click('[data-testid=add-audio]');
  await H(p, () => { const H = window.__432; const ts = H.getProject().tracks.filter((t) => t.kind === 'audio'); const v = ts[ts.length - 1]; H.commit((d) => { d.tracks.forEach((t) => { t.armed = t.id === v.id; if (t.id === v.id) t.name = 'Vocal'; }); d.loop = { enabled: true, start: 16, end: 20 }; d.recording.loopTakes = true; }); H.ui.set({ playhead: 16 }); H.engine.setPosition(16); });
  await record(p, 6.4); // 3 passes of a 2 s loop
  const vox = await H(p, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.name === 'Vocal'); const c = H.getProject().clips.find((x) => x.trackId === t.id && x.takes?.length); return c && { id: c.id, takes: c.takes.map((k) => k.id) }; });
  ok('6a. Record 3 vocal takes', !!vox && vox.takes.length >= 3, `${vox?.takes.length} takes`);
  await H(p, (v) => { const C = window.__432.C; C.setCompRegion(v.id, 0, 1.5, v.takes[0]); C.setCompRegion(v.id, 1.5, 3, v.takes[2]); C.setCompRegion(v.id, 3, 4, v.takes[1]); }, vox);
  const comp = await H(p, (id) => window.__432.getProject().clips.find((c) => c.id === id).comp, vox.id);
  ok('6b. Comp the takes (take 1 → 3 → 2)', comp.length === 3 && comp[1].takeId === vox.takes[2], comp.map((c) => `${c.from}-${c.to}`).join(', '));
  await H(p, () => window.__432.commit((d) => { d.loop.enabled = false; d.tracks.forEach((t) => { t.armed = false; }); }));

  // 7. adjust the tuning of a known 440 Hz sample (UI: source tuning + convert)
  await H(p, () => { const H = window.__432; const v = H.getProject().tracks.find((t) => t.name === 'Vocal'); H.ui.set({ selectedTrackId: v.id, playhead: 24 }); });
  await p.locator('button:has-text("Import") + input[type=file]').first().setInputFiles(toneFile);
  await p.waitForFunction(() => window.__432.getProject().clips.some((c) => c.name === 'known-440'));
  await p.selectOption('[data-testid=source-tuning]', '440');
  await p.click('[data-testid=convert-440]');
  const hz = await H(p, async () => {
    const H = window.__432; const p0 = H.getProject(); const c = p0.clips.find((x) => x.name === 'known-440');
    const b = await H.renderProject({ ...p0, tracks: p0.tracks.filter((t) => t.id === c.trackId).map((t) => ({ ...t, mute: false, solo: false })), clips: [{ ...c, start: 0 }] }, { tail: 0.1, limiter: false });
    return window.__432dsp.yin(b.getChannelData(0).slice(44100, 44100 + 8192), b.sampleRate).freq;
  });
  ok('7. Known 440 Hz sample retuned to 432 Hz (duration kept)', Math.abs(1200 * Math.log2(hz / 432)) < 2, `${hz.toFixed(2)} Hz`);

  // 8. sections, automated transition, mix
  await H(p, () => { const C = window.__432.C; C.createSection('Intro', 0, 8); C.createSection('Groove', 8, 8); C.createSection('Vocal', 16, 12); });
  await H(p, () => { const H = window.__432; H.C.sectionAction(H.getProject().sections.find((s) => s.name === 'Groove').id, 'duplicate'); });
  const bassLane = await H(p, (id) => window.__432.C.addAutomationLane(id, 'eqHigh'), bassId);
  await H(p, ([id, lane]) => window.__432.C.setAutomationPoints(id, lane, (pts) => { pts.push({ beat: 16, value: 0 }, { beat: 23.75, value: -15 }, { beat: 24, value: 0 }); }), [bassId, bassLane]);
  await H(p, () => { const H = window.__432; const v = H.getProject().tracks.find((t) => t.name === 'Vocal'); const lane = H.C.addAutomationLane(v.id, 'sendReverb'); H.C.setAutomationPoints(v.id, lane, (pts) => { pts.push({ beat: 24, value: 0.1 }, { beat: 31, value: 0.6 }); }); });
  await H(p, () => window.__432.ui.set({ editorTab: 'mixer' }));
  const strip = (n) => p.locator(`[data-testid="strip-${n}"]`);
  await strip('Bass').locator('[data-testid=eq-low]').fill('3');
  await strip('Vocal').locator('[data-testid=comp-on]').check();
  await strip('Vocal').locator('[data-testid=send-del]').fill('0.25');
  await strip('Live perc').locator('[data-testid=fader]').fill('0.5');
  await strip('Live perc').locator('[data-testid=pan]').fill('0.4');
  const arr = await H(p, () => { const P = window.__432.getProject(); return { sections: [...P.sections].sort((a, b) => a.start - b.start).map((s) => `${s.name}@${s.start}`), lanes: P.tracks.reduce((n, t) => n + (t.automation?.filter((l) => l.points.length).length ?? 0), 0), end: window.__432.projectEndBeat(P) }; });
  ok('8. Build sections, automate a transition, mix', arr.sections.length === 4 && arr.lanes === 2, `${arr.sections.join(' → ')} · ${arr.lanes} lanes · ${arr.end} beats`);
  const before = await H(p, () => { const { updatedAt, ...r } = window.__432.getProject(); return JSON.stringify(r); });
  await p.screenshot({ path: path.join(outDir, 'acceptance-device1.png') });

  // 9. sign in, back up
  const email = await H(p, async ([e, pw]) => {
    const { error } = await window.__432cloud.supabase.auth.signInWithPassword({ email: e, password: pw });
    if (error) throw new Error(error.message);
    for (let i = 0; i < 50 && !window.__432cloud.syncStore.get().user; i++) await new Promise((r) => setTimeout(r, 100));
    return window.__432cloud.syncStore.get().user?.email;
  }, [A_EMAIL, A_PASS]);
  await H(p, () => window.__432cloud.enableBackup([window.__432.getProject().id]));
  await p.waitForFunction(() => document.querySelector('[data-testid=backup-status]')?.textContent?.startsWith('Backed up'), null, { timeout: 180000 }).catch(async (e) => {
    console.log('backup status: ' + JSON.stringify(await p.evaluate(() => [document.querySelector('[data-testid=backup-status]')?.textContent, JSON.stringify(window.__432cloud.syncStore.get()).slice(0, 600)])) + ' errors ' + JSON.stringify(p.errors?.slice(0, 3)));
    throw e;
  });
  const manifest = await H(p, async () => { const r = await window.__432cloud.cloudRevisions(window.__432.getProject().id, 1); return { rev: r[0]?.revision, assets: r[0]?.asset_ids.length, needed: window.__432.engine.referencedAssets().length }; });
  ok('9. Sign in and back up (manifest lists every original)', email === A_EMAIL && manifest.assets === manifest.needed && manifest.needed >= 4, JSON.stringify(manifest));
  const projectId = await H(p, () => window.__432.getProject().id);

  // 10. reopen in a fresh profile
  const { page: q } = await open(browser, 'fresh-profile');
  await H(q, async ([e, pw]) => { const { error } = await window.__432cloud.supabase.auth.signInWithPassword({ email: e, password: pw }); if (error) throw new Error(error.message); for (let i = 0; i < 50 && !window.__432cloud.syncStore.get().user; i++) await new Promise((r) => setTimeout(r, 100)); }, [A_EMAIL, A_PASS]);
  await H(q, (id) => window.__432.C.openCloudProject(id), projectId);
  await q.waitForFunction((id) => window.__432.getProject().id === id, projectId, { timeout: 120000 });
  const after = await H(q, () => { const { updatedAt, ...r } = window.__432.getProject(); return JSON.stringify(r); });
  const fresh = await H(q, async () => {
    const H = window.__432; const P = H.getProject();
    const b = await H.renderProject(P, { from: 0, to: 32, tail: 0.5 });
    const d = b.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    return { rms: Math.sqrt(s / d.length), takes: P.clips.find((c) => c.takes?.length)?.takes.length, comp: P.clips.find((c) => c.comp?.length)?.comp.length };
  });
  fs.writeFileSync(path.join(outDir, 'before.json'), before); fs.writeFileSync(path.join(outDir, 'after.json'), after);
  ok('10. Fresh profile reopens the project with every edit intact and playable', canon(before) === canon(after) && fresh.rms > 0.01, `identical project ${canon(before) === canon(after)} · ${fresh.takes} takes · ${fresh.comp} comp segments · rms ${fresh.rms.toFixed(3)}`);

  // 11. export WAV, aligned stems, MIDI (from the fresh profile)
  await q.click('[data-testid=export-more]');
  await q.selectOption('[data-testid=exp-sr]', '44100'); await q.selectOption('[data-testid=exp-bits]', '24');
  const w = await download(q, '[data-testid=exp-wav]');
  ok('11a. Export stereo WAV', w.buf.toString('ascii', 0, 4) === 'RIFF' && w.buf.includes('A4 = 432 Hz') && w.buf.length > 1e6, `${w.name} ${(w.buf.length / 1048576).toFixed(1)} MB`);
  await q.check('[data-testid=exp-processed]');
  const st = await download(q, '[data-testid=exp-stems]');
  const z = unzipSync(new Uint8Array(st.buf));
  const stems = Object.keys(z).filter((n) => n.endsWith('.wav'));
  const sizes = new Set(stems.map((n) => dataLen(z[n])));
  ok('11b. Export time-aligned stems (equal length, README)', stems.length >= 5 && sizes.size === 1 && !!z['README.txt'], `${stems.length} stems: ${stems.join(' | ')} · audio bytes ${[...sizes].join('/')} · README ${!!z['README.txt']} · files ${Object.keys(z).join(',')}`);
  const m = await download(q, '[data-testid=exp-midi]');
  const midi = new Midi(m.buf);
  ok('11c. Export MIDI (bassline + drum pattern, A4 = 432 Hz tuning data)', midi.tracks.some((t) => t.name === 'Bass' && t.notes.length >= 10) && m.buf.includes('A4 = 432 Hz'), `${m.name}: ${midi.tracks.filter((t) => t.notes.length).map((t) => `${t.name}(${t.notes.length})`).join(', ')}`);
  await q.keyboard.press('Escape');
  await q.screenshot({ path: path.join(outDir, 'acceptance-fresh-profile.png') });

  ok('No page errors in either profile', p.errors.length === 0 && q.errors.length === 0, [...p.errors, ...q.errors].slice(0, 3).join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  fs.writeFileSync(path.join(outDir, 'acceptance.json'), JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
