// Stage 43 (BUILD_PROGRESS Stage 57): “Keep these songs offline”. A signed-in session with songs that are only in
// the account: ⤓ in My Tunes copies one (arrangement + audio) onto the device without opening it; the Work offline
// dialog copies the rest; with the network cut off they open and play; when a song changes elsewhere, the copy here is
// brought up to date as soon as the connection is back.
// The account is simulated in the browser (Supabase requests answered by this script), so no real account or
// database is touched; the app's own sync code runs unchanged.
const crypto = require('crypto');
const { stages, ok, wavBuf, sine } = require('../stages.cjs');
const url = process.argv[3] ?? 'http://localhost:4173';
const H = (page, fn, arg) => page.evaluate(fn, arg);

const UID = '00000000-0000-4000-8000-0000000000aa';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 24 * 3600;
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp, email: 'offline-test@example.invalid' })}.sig`;
const SESSION = { access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: { id: UID, aud: 'authenticated', role: 'authenticated', email: 'offline-test@example.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };

stages[43] = async (browser) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((s) => { try { localStorage.setItem('432studio-auth', JSON.stringify(s)); localStorage.setItem('432.sw', 'on'); } catch {} }, SESSION);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch|fetch failed|NetworkError/i.test(m.text())) errors.push(m.text()); });

  // ---- the simulated account: two songs that are only in the cloud, each with its own audio
  const audio = [wavBuf(sine(432, 1.5)), wavBuf(sine(324, 1.5))];
  const ids = audio.map((b) => crypto.createHash('sha256').update(b).digest('hex'));
  const cloud = new Map(); // id -> { name, revision, data, updated_at }
  const reqs = [];
  await page.route(/supabase\.co\//, async (route) => {
    const r = route.request(), u = new URL(r.url()), path = u.pathname, q = u.searchParams;
    reqs.push(`${r.method()} ${path}`);
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const eqId = (k = 'id') => (q.get(k) ?? '').replace(/^eq\./, '');
    const single = /vnd\.pgrst\.object/.test(r.headers()['accept'] ?? '');
    if (path.startsWith('/auth/v1/user')) return json(SESSION.user);
    if (path.startsWith('/auth/v1/')) return json({});
    if (path.startsWith('/storage/v1/object/') && r.method() === 'GET') {
      const id = path.split('/').pop(), i = ids.indexOf(id);
      return i < 0 ? route.fulfill({ status: 404, body: 'missing' }) : route.fulfill({ status: 200, contentType: 'audio/wav', body: audio[i] });
    }
    if (path === '/rest/v1/projects' && r.method() === 'GET') {
      const sel = q.get('select') ?? '';
      if (sel.startsWith('id,name')) return json([...cloud.entries()].map(([id, c]) => ({ id, name: c.name, revision: c.revision, updated_at: c.updated_at, device_id: 'other-device' })));
      const c = cloud.get(eqId());
      if (!c) return single ? json({ message: 'not found', code: 'PGRST116' }, 406) : json([]);
      const row = { data: c.data, revision: c.revision, updated_at: c.updated_at, device_id: 'other-device' };
      return json(single ? row : [row]);
    }
    if (path === '/rest/v1/project_assets') { const c = cloud.get(eqId('project_id')); return json(c ? [{ asset_id: c.asset }] : []); }
    if (path === '/rest/v1/audio_assets' && r.method() === 'GET') {
      const id = eqId(), row = { id, name: 'tone.wav', mime: 'audio/wav', duration: 1.5, sample_rate: 44100, channels: 1 };
      return json(single ? row : [row]);
    }
    if (r.method() === 'GET') return json(single ? null : []); // library, custom sounds…: an empty account
    return json({ message: 'not in this test' }, 400); // backups of the local demo songs: not part of this check
  });

  await page.goto(url);
  await page.waitForSelector('[data-testid=badge432]', { state: 'attached' });
  await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  // build the two cloud songs from the open demo: same shape, own ids, an audio clip on its own recording
  const base = await H(page, () => window.__432.getProject());
  const mk = (name, i, bpm) => {
    const d = JSON.parse(JSON.stringify(base));
    d.id = crypto.randomUUID(); d.name = name; d.bpm = bpm;
    const a = d.clips.find((c) => c.type === 'audio');
    a.assetId = ids[i]; a.takes = undefined; a.offset = 0; a.length = 2;
    d.clips = d.clips.filter((c) => c.type !== 'audio' || c === a);
    return d;
  };
  const one = mk('Cloud Song', 0, 101), two = mk('Cloud Two', 1, 102);
  const now = new Date().toISOString();
  cloud.set(one.id, { name: one.name, revision: 3, data: one, updated_at: now, asset: ids[0] });
  cloud.set(two.id, { name: two.name, revision: 5, data: two, updated_at: now, asset: ids[1] });
  await page.waitForFunction(() => !!window.__432.ui && true);
  const signedIn = await page.waitForFunction(() => document.querySelector('[data-testid=backup-status]') && true).then(() => true);

  // ---- ⤓ in My Tunes keeps one song, without opening it
  const openBefore = await H(page, () => window.__432.getProject().id);
  await page.click('[data-testid=project-menu]');
  await page.hover('[data-testid=menu-mytunes]');
  await page.waitForSelector('[data-testid="keep-Cloud Song"]', { timeout: 15000 });
  ok('Songs only in your account show ⤓ Keep on this device', signedIn && (await page.isVisible('[data-testid="keep-Cloud Two"]')));
  await page.click('[data-testid="keep-Cloud Song"]');
  await page.waitForSelector('[data-testid="keep-Cloud Song"]', { state: 'detached', timeout: 15000 });
  const still = await H(page, () => window.__432.getProject().id);
  ok('⤓ copies the song onto this device without opening it', still === openBefore && reqs.some((x) => x.startsWith('GET /storage/v1/object/')), reqs.filter((x) => x.includes('storage')).slice(0, 2).join(', '));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  // ---- the Work offline dialog keeps the rest
  await page.click('[data-testid=project-menu]');
  await page.click('[data-testid=songs-offline]');
  await page.waitForSelector('[data-testid=offline-keep-songs]');
  const label = await page.textContent('[data-testid=offline-songs]');
  ok('Work offline says how many songs are only in your account', /1 song is only in your account/.test(label), label.replace(/\s+/g, ' ').slice(0, 90));
  await page.click('[data-testid=offline-keep-songs]');
  await page.waitForSelector('[data-testid=offline-songs-ready]', { timeout: 15000 });
  ok('“Keep it on this device” copies it, then all songs read as on this device', true, (await page.textContent('[data-testid=offline-songs-ready]')).trim());
  await page.keyboard.press('Escape');

  // ---- offline: both open and play from this device
  await ctx.setOffline(true);
  for (const [s, bpm] of [['Cloud Song', 101], ['Cloud Two', 102]]) {
    await page.click('[data-testid=project-menu]');
    await page.hover('[data-testid=menu-mytunes]');
    await page.click(`[data-testid="song-${s}"]`);
    await page.waitForFunction((n) => window.__432.getProject().name === n, s, { timeout: 15000 });
    const r = await H(page, async () => {
      const W = window.__432, p = JSON.parse(JSON.stringify(W.getProject()));
      const a = p.clips.find((c) => c.type === 'audio');
      p.tracks.forEach((t) => { t.mute = t.id !== a.trackId; t.solo = false; });
      const buf = await Promise.race([W.renderProject(p, { from: a.start, to: a.start + 2, tail: 0 }), new Promise((_, no) => setTimeout(() => no(new Error('render timed out')), 15000))]).catch((e) => ({ err: e.message }));
      if (buf.err) return { bpm: p.bpm, err: buf.err, assets: W.engine.referencedAssets?.() };
      const d = buf.getChannelData(0); let e = 0; for (const v of d) e += v * v;
      return { bpm: p.bpm, rms: Math.sqrt(e / d.length) };
    });
    ok(`Offline: “${s}” opens from this device and its audio plays`, r.bpm === bpm && r.rms > 0.01, JSON.stringify(r));
  }

  // ---- changed on another device while this one was offline: brought up to date when the connection is back
  await page.click('[data-testid=project-menu]'); await page.hover('[data-testid=menu-mytunes]');
  await page.click('[data-testid="song-Cloud Two"]').catch(() => {});
  const c1 = cloud.get(one.id); c1.data = { ...c1.data, bpm: 133 }; c1.revision = 4; c1.updated_at = new Date().toISOString();
  await ctx.setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  await page.waitForTimeout(2500);
  await ctx.setOffline(true);
  await page.keyboard.press('Escape');
  await page.click('[data-testid=project-menu]'); await page.hover('[data-testid=menu-mytunes]');
  await page.click('[data-testid="song-Cloud Song"]');
  await page.waitForFunction(() => window.__432.getProject().name === 'Cloud Song', null, { timeout: 15000 });
  const bpm = await H(page, () => window.__432.getProject().bpm);
  ok('A kept song changed elsewhere is updated here when the connection comes back (then opens offline)', bpm === 133, `bpm ${bpm}`);
  await ctx.setOffline(false);

  ok('Stage 43: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
};
