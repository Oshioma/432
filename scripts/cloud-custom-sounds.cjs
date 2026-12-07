// Custom kicks / snares / Keys sounds sync across devices: save on device 1 → appears on device 2 (with its sample audio),
// remove on device 2 → gone on device 1, guest sounds join the account at sign-in, sign-out clears this device,
// another account never sees them. Needs two test accounts: A_EMAIL A_PASS B_EMAIL B_PASS.
// Usage: node scripts/cloud-custom-sounds.cjs [url]
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:4173';
const { A_EMAIL, A_PASS, B_EMAIL, B_PASS } = process.env;
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function wav(freq, sec, sr = 44100) {
  const n = Math.round(sec * sr), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  const r = Math.random() * 0.01;
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round((0.5 + r) * Math.exp(-i / sr * 12) * Math.sin(2 * Math.PI * freq * i / sr) * 32767), 44 + i * 2);
  return b;
}

async function device(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(page.nextName ?? d.defaultValue()) : d.accept()));
  await page.goto(url);
  await page.waitForFunction(() => window.__432?.getProject() && window.__432cloud?.syncStore.get().authReady);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  await page.evaluate(() => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
  await page.waitForSelector('[data-testid=pad-sounds]');
  return { ctx, page };
}
const signIn = (page, email, pass) => page.evaluate(async ([e, p]) => { const { error } = await window.__432cloud.supabase.auth.signInWithPassword({ email: e, password: p }); if (error) return error.message; await new Promise((r) => setTimeout(r, 300)); await window.__432cloud.syncCustomSounds(true); return 'ok'; }, [email, pass]);
const slots = (page) => page.evaluate(() => { const s = window.__432cloud.customSounds.get(); return { kick: s.kick.map((x) => x.sound?.name ?? null), snare: s.snare.map((x) => x.sound?.name ?? null), keys: s.keys.map((x) => x.sound?.name ?? null), error: s.error }; });
const keysTrack = (page) => page.evaluate(() => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'synth'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); return t.id; });
const drumsTrack = (page) => page.evaluate(() => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, editorTab: 'instrument' }); });
const pickPad = (page, name) => page.locator('[data-testid^=padsel-]', { hasText: new RegExp(`^${name}( ·|$)`) }).first().click();
const sync = (page) => page.evaluate(() => window.__432cloud.syncCustomSounds(true));

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const d1 = await device(browser), d2 = await device(browser);
  const p1 = d1.page, p2 = d2.page;
  // start clean: empty both test accounts' custom sounds in the cloud, then sign device 2 out again
  for (const [e, pw] of [[A_EMAIL, A_PASS], [B_EMAIL, B_PASS]]) {
    await p2.evaluate(async ([e, pw]) => { const sb = window.__432cloud.supabase; await sb.auth.signInWithPassword({ email: e, password: pw }); const { data: { user } } = await sb.auth.getUser(); await sb.from('custom_sounds').delete().eq('owner', user.id); await sb.auth.signOut(); }, [e, pw]);
  }
  await sleep(500);

  // ---- guest on device 1 saves a kick, then signs in: it joins the account
  await p1.evaluate(() => window.__432.commit((d) => { const p = d.tracks.find((x) => x.kind === 'drums').drums.pads[0]; p.decay = 0.61; p.rootNote = 33; }));
  await pickPad(p1, 'Kick'); await p1.click('[data-testid="kickcat-Custom"]');
  p1.nextName = 'Guest Kick'; await p1.click('[data-testid="custom-save-2"]');
  await p1.waitForSelector('[data-testid="sound-Guest Kick"]');
  ok('Device 1 signed in as A', (await signIn(p1, A_EMAIL, A_PASS)) === 'ok');
  // a tweaked kick and a sample snare, saved while signed in
  await p1.click('[data-testid="kickcat-Custom"]');
  p1.nextName = 'Sync Kick'; await p1.click('[data-testid="custom-save-0"]'); await p1.waitForSelector('[data-testid="sound-Sync Kick"]');
  await pickPad(p1, 'Snare');
  await p1.locator('.drumside input[type=file]').first().setInputFiles({ name: 'snap.wav', mimeType: 'audio/wav', buffer: wav(216, 0.4) });
  await p1.waitForFunction(() => { const H = window.__432; return H.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[1].voice === 'sample'; });
  await p1.click('[data-testid="snarecat-Custom"]');
  p1.nextName = 'Sample Snare'; await p1.click('[data-testid="custom-save-4"]'); await p1.waitForSelector('[data-testid="sound-Sample Snare"]');
  // a Keys sound with tweaked knobs (synth libraries sync too)
  await keysTrack(p1); await p1.waitForSelector('[data-testid=synth-sounds]');
  await p1.evaluate(() => window.__432.commit((d) => { d.tracks.find((x) => x.kind === 'synth').synth.cutoff = 2345; }));
  await p1.click('[data-testid="keyscat-Custom"]');
  p1.nextName = 'Sync Keys'; await p1.click('[data-testid="custom-save-1"]'); await p1.waitForSelector('[data-testid="sound-Sync Keys"]');
  await sleep(800);
  const s1 = await slots(p1);
  const note = await p1.textContent('[data-testid=custom-sync-note]').catch(() => '');
  await drumsTrack(p1); await p1.waitForSelector('[data-testid=pad-sounds]');
  ok('Signed in, device 1 shows its sounds synced (guest kick joined the account)', s1.kick[0] === 'Sync Kick' && s1.kick[2] === 'Guest Kick' && s1.snare[4] === 'Sample Snare' && s1.keys[1] === 'Sync Keys' && !s1.error && /Synced to your account/.test(note), JSON.stringify(s1) + ' · ' + note);

  // ---- device 2: sign in → the same sounds, with the sample audio downloaded
  ok('Device 2 signed in as A', (await signIn(p2, A_EMAIL, A_PASS)) === 'ok');
  const s2 = await slots(p2);
  const sample = await p2.evaluate(async () => { const s = window.__432cloud.customSounds.get().snare[4].sound; return { voice: s?.pad.voice, has: s?.pad.assetId ? await window.__432.idb.hasAsset(s.pad.assetId) : false }; });
  ok('Device 2 gets the same custom kicks and snares, including the sample audio', s2.kick[0] === 'Sync Kick' && s2.kick[2] === 'Guest Kick' && s2.snare[4] === 'Sample Snare' && sample.voice === 'sample' && sample.has, JSON.stringify({ ...s2, sample }));
  // use it on device 2: settings arrive intact
  await pickPad(p2, 'Kick'); await p2.click('[data-testid="kickcat-Custom"]'); await p2.dblclick('[data-testid="sound-Sync Kick"]'); await sleep(100);
  const used = await p2.evaluate(() => { const p = window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[0]; return { decay: p.decay, root: p.rootNote }; });
  ok('Double-clicking the synced kick on device 2 gives exactly the settings saved on device 1', used.decay === 0.61 && used.root === 33, JSON.stringify(used));
  await keysTrack(p2); await p2.waitForSelector('[data-testid=synth-sounds]');
  await p2.click('[data-testid="keyscat-Custom"]'); await p2.dblclick('[data-testid="sound-Sync Keys"]'); await sleep(100);
  const ks = await p2.evaluate(() => { const s = window.__432.getProject().tracks.find((x) => x.kind === 'synth').synth; return { cutoff: s.cutoff, role: s.role, preset: s.preset }; });
  ok('The Keys sound saved on device 1 arrives on device 2 with its knob settings', ks.cutoff === 2345 && ks.role === 'keys' && /^custom:/.test(ks.preset), JSON.stringify(ks));
  await drumsTrack(p2); await p2.waitForSelector('[data-testid=pad-sounds]');

  // ---- remove on device 2 → gone on device 1; save on device 2 → appears on device 1
  await p2.click('[data-testid="remove-Guest Kick"]'); await p2.waitForSelector('[data-testid="custom-save-2"]');
  p2.nextName = 'From D2'; await p2.click('[data-testid="custom-save-7"]'); await p2.waitForSelector('[data-testid="sound-From D2"]');
  await sleep(500); await sync(p1);
  const s1b = await slots(p1);
  ok('Changes on device 2 (remove one, save one) reach device 1 on its next sync', s1b.kick[2] === null && s1b.kick[7] === 'From D2' && s1b.kick[0] === 'Sync Kick', JSON.stringify(s1b.kick));

  // ---- sign out on device 1: account sounds leave this device; account B never sees A's sounds
  await p1.evaluate(() => window.__432cloud.supabase.auth.signOut()); await sleep(700);
  const out = await slots(p1);
  ok('Signing out clears the account\'s sounds from that device (they stay in the cloud)', [...out.kick, ...out.snare, ...out.keys].every((x) => x === null), JSON.stringify(out));
  ok('Account B signs in on device 1', (await signIn(p1, B_EMAIL, B_PASS)) === 'ok');
  const b = await slots(p1);
  const direct = await p1.evaluate(async () => (await window.__432cloud.supabase.from('custom_sounds').select('slot')).data?.length ?? -1);
  ok('Account B sees none of A\'s custom sounds (slots and direct table read)', [...b.kick, ...b.snare, ...b.keys].every((x) => x === null) && direct === 0, JSON.stringify({ ...b, direct }));

  ok('No page errors', [...p1.errors, ...p2.errors].length === 0, [...p1.errors, ...p2.errors].slice(0, 3).join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
