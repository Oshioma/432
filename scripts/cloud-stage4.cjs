// Stage 4 cloud checks (needs A_EMAIL/A_PASS test account; optional PREVIEW_URL for the isolation check).
// Usage: node scripts/cloud-stage4.cjs [url] [outdir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const url = process.argv[2] ?? 'http://localhost:4173';
const outDir = process.argv[3] ?? 'test-results';
const { A_EMAIL, A_PASS, PREVIEW_URL } = process.env;
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function wav(seconds, fn, sr = 44100) {
  const n = Math.round(seconds * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(fn(i / sr) * 32767))), 44 + i * 2);
  return buf;
}
const salt = Math.random() * 0.01;
const loop = wav(4, (t) => { const b = t % 0.25; return (0.6 + salt) * Math.exp(-b * 25) * Math.sin(2 * Math.PI * (Math.floor(t / 0.25) % 2 ? 180 : 60) * b); });
const vox = wav(6, (t) => (0.4 + salt) * Math.sin(2 * Math.PI * 220 * t) * Math.min(1, t * 5));

async function open(browser, u = url) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(u);
  await page.waitForFunction(() => window.__432?.getProject() && window.__432cloud?.syncStore.get().authReady);
  return { ctx, page };
}
const signIn = (page) => page.evaluate(async ([email, password]) => {
  const { error } = await window.__432cloud.supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  for (let i = 0; i < 50 && !window.__432cloud.syncStore.get().user; i++) await new Promise((r) => setTimeout(r, 100));
  return window.__432cloud.syncStore.get().user?.email;
}, [A_EMAIL, A_PASS]);
const pill = (page) => page.$eval('[data-testid=backup-status]', (el) => el.textContent);
const waitPill = (page, t, timeout = 40000) => page.waitForFunction((x) => document.querySelector('[data-testid=backup-status]')?.textContent?.startsWith(x), t, { timeout });

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const loopFile = path.join(outDir, 'c4-loop.wav'); fs.writeFileSync(loopFile, loop);
  const voxFile = path.join(outDir, 'c4-vox.wav'); fs.writeFileSync(voxFile, vox);
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

  // ---- device 1: guest builds a v2 project (slicer pads + a comp clip with takes)
  const { ctx: c1, page: p1 } = await open(browser);
  await p1.evaluate(() => window.__432.C.stopTransport());
  await p1.click('[data-testid=project-menu]'); await p1.click('text=New empty project');
  await p1.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await p1.evaluate(() => window.__432.commit((d) => { d.name = 'Stage 4 cloud song'; }));
  const drumsId = await p1.evaluate(() => { const H = window.__432; const d = H.getProject().tracks.find((t) => t.kind === 'drums'); H.ui.set({ selectedTrackId: d.id, editorTab: 'instrument', drumSlicer: true }); return d.id; });
  await p1.locator('button:has-text("Load loop to slice…") + input[type=file]').setInputFiles(loopFile);
  await p1.waitForFunction((id) => !!window.__432.getProject().tracks.find((t) => t.id === id).drums.slicer, drumsId);
  await p1.evaluate((id) => window.__432.C.buildSlicePattern(id, 0), drumsId);
  await p1.evaluate(() => { const H = window.__432; const a = H.getProject().tracks.find((t) => t.kind === 'audio'); H.ui.set({ selectedTrackId: a.id, playhead: 8 }); });
  await p1.locator('button:has-text("Import") + input[type=file]').first().setInputFiles(voxFile);
  await p1.waitForFunction(() => window.__432.getProject().clips.some((c) => c.name === 'c4-vox'));
  // make it a comp clip with two takes that point into the same original (as loop recording does)
  await p1.evaluate(() => window.__432.commit((d) => { const c = d.clips.find((x) => x.name === 'c4-vox'); c.recorded = true; c.length = 4; c.takes = [{ id: 'tk1', assetId: c.assetId, offset: 0, name: 'Take 1', recordedAt: 1 }, { id: 'tk2', assetId: c.assetId, offset: 2, name: 'Take 2', recordedAt: 2 }]; c.activeTake = 'tk1'; c.comp = [{ from: 1, to: 2, takeId: 'tk2' }]; }));
  const guest = await pill(p1);
  ok('Guest has the full studio (slicer + takes) with local saves', /Saved on this device/.test(guest), guest);

  // ---- sign in and back up explicitly
  ok('Sign in with email account', (await signIn(p1)) === A_EMAIL);
  const pid = await p1.evaluate(() => window.__432.getProject().id);
  await p1.click('[data-testid=project-menu]'); await p1.click('text=Projects…');
  await p1.click(`tr:has-text("Stage 4 cloud song") a:has-text("Back up")`);
  await waitPill(p1, 'Backed up');
  const up1 = await p1.evaluate(() => ({ ...window.__432cloud.uploadStats }));
  const man = await p1.evaluate(async (id) => {
    const H = window.__432, p = H.getProject();
    const rev = await window.__432cloud.cloudRevisions(id, 5);
    const refs = new Set(); p.clips.forEach((c) => { if (c.type === 'audio') { refs.add(c.assetId); (c.takes || []).forEach((t) => refs.add(t.assetId)); } }); p.tracks.forEach((t) => { t.drums?.slicer && refs.add(t.drums.slicer.assetId); t.drums?.pads.forEach((x) => x.assetId && refs.add(x.assetId)); });
    const { data: objs } = await window.__432cloud.supabase.storage.from('audio').list(window.__432cloud.syncStore.get().user.id, { limit: 1000 });
    const names = new Set(objs.map((o) => o.name));
    return { rev: rev[0], refs: [...refs], allRemote: [...refs].every((r) => names.has(r)) };
  }, pid);
  ok('Revision manifest lists every original the revision needs', man.rev && man.rev.asset_ids.length === man.refs.length && man.refs.every((r) => man.rev.asset_ids.includes(r)), `rev ${man.rev?.revision}: ${man.rev?.asset_ids.length} assets, v${man.rev?.schema_version}`);
  ok('“Backed up” only with all originals in private storage', man.allRemote, `${man.refs.length} originals, ${up1.count} uploads`);

  // ---- trim / MIDI / mixer edits: new revisions, no re-upload
  const waitRev = async (r) => {
    for (let i = 0; i < 80; i++) {
      const cur = await p1.evaluate(async (id) => (await window.__432cloud.cloudRevisions(id, 1))[0]?.revision ?? 0, pid);
      if (cur >= r) return cur;
      await sleep(500);
    }
    throw new Error(`cloud revision ${r} not reached`);
  };
  await p1.evaluate(() => window.__432.commit((d) => { const c = d.clips.find((x) => x.name === 'c4-vox'); c.offset = 0.5; c.length = 3; }));
  await waitRev(man.rev.revision + 1);
  await p1.evaluate(() => window.__432.commit((d) => { const k = d.tracks.find((t) => t.kind === 'synth'); d.clips.push({ id: 'm1', type: 'midi', trackId: k.id, name: 'M', start: 0, length: 4, notes: [{ id: 'n1', pitch: 60, start: 0, length: 1, velocity: 100 }] }); }));
  await waitRev(man.rev.revision + 2);
  await p1.evaluate(() => window.__432.commit((d) => { d.tracks[0].volume = 0.5; d.tracks[0].pan = -0.3; d.tracks[0].fx.sendReverb = 0.4; }));
  await waitRev(man.rev.revision + 3);
  await waitPill(p1, 'Backed up');
  await sleep(500);
  const up2 = await p1.evaluate(() => ({ ...window.__432cloud.uploadStats }));
  const revs = await p1.evaluate(async (id) => (await window.__432cloud.cloudRevisions(id, 10)).map((r) => r.revision), pid);
  ok('Trim, MIDI and mixer edits back up without re-uploading audio', up2.count === up1.count && revs[0] >= (man.rev.revision + 3), `uploads ${up1.count} → ${up2.count}, revisions ${revs.join(',')}`);

  // ---- interrupted upload: new audio, go offline mid-backup, come back
  await p1.evaluate(() => window.__432.ui.set({ playhead: 40 }));
  const big = path.join(outDir, 'c4-big.wav'); fs.writeFileSync(big, wav(40, (t) => (0.3 + salt) * Math.sin(2 * Math.PI * 330 * t)));
  await p1.locator('button:has-text("Import") + input[type=file]').first().setInputFiles(big);
  await p1.waitForFunction(() => /Backing up/.test(document.querySelector('[data-testid=backup-status]').textContent), null, { timeout: 15000 }).catch(() => {});
  await c1.setOffline(true);
  await p1.evaluate(() => window.dispatchEvent(new Event('offline')));
  await sleep(2500);
  const during = await pill(p1);
  const revOff = await p1.evaluate(async (id) => { try { return (await window.__432cloud.cloudRevisions(id, 1))[0]?.revision; } catch { return 'offline'; } }, pid);
  ok('Interrupted upload is not reported as backed up', !/^Backed up/.test(during), `${during} (cloud rev ${revOff})`);
  await c1.setOffline(false);
  await p1.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitPill(p1, 'Backed up', 90000);
  const after = await p1.evaluate(async (id) => { const r = (await window.__432cloud.cloudRevisions(id, 1))[0]; const p = window.__432.getProject(); const c = p.clips.find((x) => x.name === 'c4-big'); return { has: r.asset_ids.includes(c.assetId), rev: r.revision }; }, pid);
  ok('After reconnecting the retry finishes; the new audio is in the manifest', after.has, JSON.stringify(after));

  // ---- fresh profile: open from the cloud, v2 data intact and playable
  const { ctx: c2, page: p2 } = await open(browser);
  await signIn(p2);
  await p2.click('[data-testid=project-menu]'); await p2.click('text=Projects…');
  await p2.waitForSelector('tr:has-text("Stage 4 cloud song") button:has-text("Open")', { timeout: 20000 });
  await p2.click('tr:has-text("Stage 4 cloud song") button:has-text("Open")');
  await p2.waitForFunction(() => window.__432.getProject().name === 'Stage 4 cloud song', null, { timeout: 60000 });
  await waitPill(p2, 'Backed up');
  const fresh = await p2.evaluate(async () => {
    const H = window.__432, p = H.getProject();
    const vox = p.clips.find((c) => c.name === 'c4-vox');
    const d = p.tracks.find((t) => t.kind === 'drums');
    const buf = await H.renderProject(p, { from: 0, to: 12, tail: 0.2 });
    const x = buf.getChannelData(0); let e = 0; for (const v of x) e += v * v;
    return { takes: vox.takes.length, comp: vox.comp.length, offset: vox.offset, slices: d.drums.pads.filter((pd) => pd.start != null).length, slicer: !!d.drums.slicer, vol: p.tracks[0].volume, rms: Math.sqrt(e / x.length), version: p.version };
  });
  ok('Fresh profile restores takes, comp, slices, mixer and audio', fresh.takes === 2 && fresh.comp === 1 && fresh.offset === 0.5 && fresh.slices > 4 && fresh.slicer && fresh.vol === 0.5 && fresh.rms > 0.01, JSON.stringify(fresh));

  // ---- a v1 cloud row (written by the first release) opens and is migrated
  const v1 = await p2.evaluate(async () => {
    const sb = window.__432cloud.supabase, id = crypto.randomUUID();
    const data = { id, name: 'Old v1 song', bpm: 96, beatsPerBar: 4, tuning: { a4: 432, temperament: '12-TET' }, loop: { enabled: false, start: 0, end: 16 }, tracks: [{ id: 't1', name: 'Keys', kind: 'synth', color: '#e8b04a', volume: 0.8, pan: 0, mute: false, solo: false, armed: false, synth: { preset: 'Pure Sine', wave: 'sine', wave2: 'none', detune2: 0, octave2: 0, mix2: 0, sub: 0, attack: 0.01, decay: 0.1, sustain: 1, release: 0.05, cutoff: 20000, resonance: 0.0001, filterEnv: 0, gain: 0.5 } }], clips: [{ id: 'c1', type: 'midi', trackId: 't1', name: 'A', start: 0, length: 4, notes: [{ id: 'n', pitch: 69, start: 0, length: 4, velocity: 100 }] }], createdAt: 1, updatedAt: 1, version: 1 };
    const r = await sb.rpc('save_project', { p_id: id, p_name: 'Old v1 song', p_data: data, p_base_revision: 0, p_asset_ids: [], p_device: 'legacy' });
    return { id, status: r.data?.status };
  });
  ok('v1 project row accepted by the current backend', v1.status === 'ok', v1.status);
  await c2.close();

  // ---- preview isolation
  if (PREVIEW_URL) {
    const { ctx: c3, page: p3 } = await open(browser, PREVIEW_URL);
    const iso = await p3.evaluate(() => ({ client: !!window.__432cloud.supabase, badge: !!document.querySelector('[data-testid=preview-badge]') }));
    ok('Preview build is isolated: no cloud client, preview badge shown', !iso.client && iso.badge, JSON.stringify(iso));
    await c3.close();
  }
  ok('No page errors', p1.errors.length === 0, p1.errors.slice(0, 3).join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  fs.writeFileSync(path.join(outDir, 'cloud-stage4.json'), JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
})();
