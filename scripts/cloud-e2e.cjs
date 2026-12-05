// Cloud backup end-to-end: guest song → sign in → back up → open in a fresh profile → offline edit →
// reconnect → conflict → cross-account isolation. Needs two existing test accounts:
//   A_EMAIL A_PASS B_EMAIL B_PASS env vars. Usage: node scripts/cloud-e2e.cjs [url] [outdir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const url = process.argv[2] ?? 'http://localhost:4173';
const outDir = process.argv[3] ?? '.';
const { A_EMAIL, A_PASS, B_EMAIL, B_PASS } = process.env;
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

function sineWav(freq, sec, sr = 44100) {
  const n = Math.round(sec * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  const r = Math.random() * 0.01; // unique bytes per run so the upload path is exercised
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round((0.5 + r) * Math.sin(2 * Math.PI * freq * i / sr) * 32767), 44 + i * 2);
  return buf;
}

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__432?.getProject()?.clips.length >= 0 && window.__432cloud?.syncStore.get().authReady);
  return { ctx, page };
}
const signIn = (page, email, password) => page.evaluate(async ([email, password]) => {
  const { error } = await window.__432cloud.supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  for (let i = 0; i < 50 && !window.__432cloud.syncStore.get().user; i++) await new Promise((r) => setTimeout(r, 100));
  return window.__432cloud.syncStore.get().user?.email;
}, [email, password]);
const pill = (page) => page.$eval('[data-testid=backup-status]', (el) => el.textContent);
const waitPill = (page, text, timeout = 30000) => page.waitForFunction((t) => document.querySelector('[data-testid=backup-status]')?.textContent?.startsWith(t), text, { timeout });

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

  // ---------------- device 1: guest
  const d1 = await open(browser);
  const p1 = d1.page;
  await p1.evaluate(() => window.__432.ui.set({}));
  await p1.click('[data-testid=project-menu]');
  await p1.click('text=New empty project');
  await p1.waitForFunction(() => window.__432.getProject().name === 'Untitled song');
  await p1.evaluate(() => window.__432.commit((d) => { d.name = 'Cloud test song'; }));
  // add MIDI via UI: double-click Keys lane, then click in the piano roll
  const lane = await p1.$('[data-testid="lane-Keys"]');
  const lb = await lane.boundingBox();
  await p1.mouse.dblclick(lb.x + 20, lb.y + 30);
  await p1.waitForSelector('[data-testid=piano-grid]');
  const gb = await (await p1.$('[data-testid=piano-grid]')).boundingBox();
  await p1.mouse.click(gb.x + 40, gb.y + gb.height / 2);
  await p1.mouse.click(gb.x + 140, gb.y + gb.height / 2 - 28);
  const wavPath = path.join(outDir, 'cloud-tone.wav');
  fs.writeFileSync(wavPath, sineWav(261.63, 2));
  await (await p1.$('input[type=file][accept*="audio"]')).setInputFiles(wavPath);
  await p1.waitForFunction(() => window.__432.getProject().clips.some((c) => c.type === 'audio'));
  const guest = await p1.evaluate(() => { const p = window.__432.getProject(); return { id: p.id, notes: p.clips.filter((c) => c.type === 'midi').reduce((n, c) => n + c.notes.length, 0), audio: p.clips.filter((c) => c.type === 'audio').length }; });
  await p1.waitForTimeout(500);
  ok('Guest creates a song with MIDI and audio (no account)', guest.notes === 2 && guest.audio === 1, JSON.stringify(guest));
  ok('Guest status reads “Saved on this device”', (await pill(p1)).startsWith('Saved on this device'), await pill(p1));

  // sign in and back up existing local projects
  ok('Sign in (account A)', (await signIn(p1, A_EMAIL, A_PASS)) === A_EMAIL);
  await p1.click('[data-testid=account]');
  await p1.click('[data-testid=backup-all]');
  await p1.keyboard.press('Escape');
  await waitPill(p1, 'Backed up', 60000);
  ok('Existing local projects back up after sign-in', true, await pill(p1));
  const cloud1 = await p1.evaluate(async (id) => {
    const sb = window.__432cloud.supabase;
    const { data: pr } = await sb.from('projects').select('revision,name,data').eq('id', id).single();
    const { data: pa } = await sb.from('project_assets').select('asset_id').eq('project_id', id);
    const uid = (await sb.auth.getUser()).data.user.id;
    const { data: objs } = await sb.storage.from('audio').list(uid, { limit: 1000 });
    return { revision: pr.revision, name: pr.name, tracks: pr.data.tracks.length, clips: pr.data.clips.length, assets: pa.length, assetsInStorage: pa.every((a) => objs.some((o) => o.name === a.asset_id)), objects: objs.length };
  }, guest.id);
  ok('Cloud row has tracks/clips/MIDI/tuning; audio originals in private storage', cloud1.assets >= 1 && cloud1.assetsInStorage && cloud1.clips === 2, JSON.stringify(cloud1));

  // trim/pitch edits update data only — no re-upload of originals
  const uploads = [];
  p1.on('request', (r) => { if (r.url().includes('/storage/v1/object') && r.method() !== 'GET') uploads.push(r.url()); });
  await p1.evaluate(() => window.__432.commit((d) => { const c = d.clips.find((x) => x.type === 'audio'); c.length = c.length / 2; c.sourceTuning = '440'; c.convert440 = true; c.manualCents = 3; }));
  await p1.waitForTimeout(300);
  await waitPill(p1, 'Backed up');
  const rev2 = await p1.evaluate(async (id) => (await window.__432cloud.supabase.from('projects').select('revision,data').eq('id', id).single()).data, guest.id);
  const ac = rev2.data.clips.find((c) => c.type === 'audio');
  ok('Trim + pitch edit backs up without re-uploading audio', uploads.length === 0 && rev2.revision > cloud1.revision && ac.convert440 && ac.manualCents === 3, `uploads=${uploads.length}, revision ${cloud1.revision}→${rev2.revision}`);

  // offline edit → reconnect
  await d1.ctx.setOffline(true);
  await p1.evaluate(() => window.__432.commit((d) => { const c = d.clips.find((x) => x.type === 'midi'); c.notes.push({ id: 'offline-note', pitch: 72, start: 2, length: 1, velocity: 90 }); }));
  await p1.waitForTimeout(1500);
  const offPill = await pill(p1);
  const savedLocally = await p1.evaluate(async (id) => (await window.__432.idb.getProject(id)).clips.some((c) => c.type === 'midi' && c.notes.some((n) => n.id === 'offline-note')), guest.id);
  ok('Offline edit saves immediately to IndexedDB and shows “Saved on this device”', savedLocally && offPill.startsWith('Saved on this device'), offPill);
  await d1.ctx.setOffline(false);
  await waitPill(p1, 'Backed up', 45000);
  const rev3 = await p1.evaluate(async (id) => (await window.__432cloud.supabase.from('projects').select('revision,data').eq('id', id).single()).data, guest.id);
  ok('Offline edit backs up after reconnecting', rev3.revision > rev2.revision && rev3.data.clips.some((c) => c.type === 'midi' && c.notes.some((n) => n.id === 'offline-note')), `revision ${rev2.revision}→${rev3.revision}`);

  // ---------------- device 2: fresh browser profile, same account
  const d2 = await open(browser);
  const p2 = d2.page;
  await signIn(p2, A_EMAIL, A_PASS);
  await p2.evaluate(() => window.__432.ui.set({ dialog: 'projects' }));
  await p2.waitForSelector('[data-testid="cloud-open-Cloud test song"]', { timeout: 20000 });
  await p2.click('[data-testid="cloud-open-Cloud test song"]');
  await p2.waitForFunction((id) => window.__432.getProject().id === id, guest.id, { timeout: 30000 });
  const restored = await p2.evaluate(async () => {
    const p = window.__432.getProject();
    const a = p.clips.find((c) => c.type === 'audio');
    const b = await window.__432.getDecoded(a.assetId);
    const buf = await window.__432.renderProject(p, { tail: 0.5 });
    let pk = 0; const d = buf.getChannelData(0); for (let i = 0; i < d.length; i += 3) pk = Math.max(pk, Math.abs(d[i]));
    return { name: p.name, notes: p.clips.filter((c) => c.type === 'midi').reduce((n, c) => n + c.notes.length, 0), audioSec: b.duration, convert: a.convert440, cents: a.manualCents, renderPeak: pk };
  });
  ok('Fresh profile restores the arrangement, edits and original audio', restored.notes === 3 && Math.abs(restored.audioSec - 2) < 0.01 && restored.convert && restored.cents === 3, JSON.stringify(restored));
  await p2.click('[data-testid=play]');
  await p2.waitForTimeout(1500);
  const plays = await p2.evaluate(() => { const e = window.__432.engine; const b = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(b); let s = 0; for (const v of b) s += v * v; return { playing: e.playing, rms: Math.sqrt(s / b.length) }; });
  await p2.click('[data-testid=stop]');
  ok('Restored project plays in the fresh profile', plays.playing && plays.rms > 0.005 && restored.renderPeak > 0.05, JSON.stringify(plays));
  ok('Restored copy shows “Backed up”', (await pill(p2)).startsWith('Backed up'), await pill(p2));

  // ---------------- conflict: both devices edit
  const revBefore = rev3.revision;
  await p2.evaluate(() => window.__432.commit((d) => { d.bpm = 111; }));
  await p2.waitForFunction(async ([id, r]) => ((await window.__432cloud.supabase.from('projects').select('revision').eq('id', id).single()).data?.revision ?? 0) > r, [guest.id, revBefore], { timeout: 30000, polling: 500 });
  await waitPill(p2, 'Backed up');
  await p1.evaluate(() => window.__432.commit((d) => { d.bpm = 123; }));
  await p1.waitForFunction(() => document.querySelector('[data-testid=backup-status]')?.textContent?.startsWith('Changed on two devices'), null, { timeout: 30000 });
  ok('Edits on two devices are detected as a conflict (both kept)', true, await pill(p1));
  await p1.waitForSelector('button:has-text("Keep both")');
  await p1.waitForTimeout(400);
  await p1.click('button:has-text("Keep both")');
  await p1.waitForTimeout(500);
  await waitPill(p1, 'Backed up', 30000);
  const after = await p1.evaluate(async () => {
    const all = await window.__432.idb.listProjects();
    return { open: window.__432.getProject().bpm, copies: all.filter((p) => p.name.startsWith('Cloud test song')).map((p) => `${p.name}@${p.bpm}`) };
  });
  ok('“Keep both” keeps the cloud version and saves this device’s as a copy', after.open === 111 && after.copies.some((c) => c.includes('(this device)@123')), JSON.stringify(after));

  // ---------------- isolation: account B cannot see or change A's data
  const d3 = await open(browser);
  const p3 = d3.page;
  await signIn(p3, B_EMAIL, B_PASS);
  const aUid = await p1.evaluate(async () => (await window.__432cloud.supabase.auth.getUser()).data.user.id);
  const assetId = cloud1 && (await p1.evaluate(async (id) => (await window.__432cloud.supabase.from('project_assets').select('asset_id').eq('project_id', id)).data[0].asset_id, guest.id));
  const iso = await p3.evaluate(async ([pid, aUid, assetId]) => {
    const sb = window.__432cloud.supabase;
    const r = {};
    r.selectProject = (await sb.from('projects').select('id').eq('id', pid)).data?.length ?? 0;
    r.listAll = (await sb.from('projects').select('id')).data?.filter((x) => x.id === pid).length ?? 0;
    r.update = (await sb.from('projects').update({ name: 'hacked' }).eq('id', pid).select()).data?.length ?? 0;
    r.del = (await sb.from('projects').delete().eq('id', pid).select()).data?.length ?? 0;
    r.assetsRows = (await sb.from('audio_assets').select('id').eq('owner', aUid)).data?.length ?? 0;
    r.manifests = (await sb.from('project_revisions').select('revision').eq('project_id', pid)).data?.length ?? 0;
    const fake = await sb.from('project_revisions').insert({ project_id: pid, revision: 9999, owner: aUid, asset_ids: [] });
    r.forgeManifest = fake.error ? 'denied' : 'INSERTED';
    const dl = await sb.storage.from('audio').download(`${aUid}/${assetId}`);
    r.download = dl.data ? 'GOT FILE' : 'denied';
    const ls = await sb.storage.from('audio').list(aUid);
    r.listObjects = ls.data?.length ?? 0;
    const up = await sb.storage.from('audio').upload(`${aUid}/evil`, new Blob(['x']));
    r.uploadIntoA = up.error ? 'denied' : 'UPLOADED';
    const signed = await sb.storage.from('audio').createSignedUrl(`${aUid}/${assetId}`, 60);
    r.signedUrl = signed.data?.signedUrl ? 'GOT URL' : 'denied';
    const rpc = await sb.rpc('save_project', { p_id: pid, p_name: 'x', p_data: { tuning: { a4: 432 } }, p_base_revision: 0, p_asset_ids: [], p_device: 'b' });
    r.rpcOverwrite = rpc.error ? 'denied' : JSON.stringify(rpc.data);
    const anon = await fetch(`${sb.storageUrl ?? ''}`).catch(() => null); void anon;
    return r;
  }, [guest.id, aUid, assetId]);
  const isolated = iso.selectProject === 0 && iso.listAll === 0 && iso.update === 0 && iso.del === 0 && iso.assetsRows === 0 && iso.manifests === 0 && iso.forgeManifest === 'denied' && iso.download === 'denied' && iso.listObjects === 0 && iso.uploadIntoA === 'denied' && iso.signedUrl === 'denied' && iso.rpcOverwrite === 'denied';
  ok('Account B cannot read, list, change, delete or overwrite A’s projects, manifests or recordings', isolated, JSON.stringify(iso));
  const stillThere = await p1.evaluate(async (id) => (await window.__432cloud.supabase.from('projects').select('name').eq('id', id).single()).data?.name, guest.id);
  ok('A’s project unchanged after B’s attempts', stillThere === 'Cloud test song', stillThere);

  for (const p of [p1, p2, p3]) if (p.errors.length) console.log('page errors:', p.errors);
  fs.writeFileSync(path.join(outDir, 'cloud-results.json'), JSON.stringify(results, null, 1));
  await browser.close();
  process.exit(results.every((r) => r.pass) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
