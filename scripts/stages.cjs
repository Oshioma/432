// Per-stage browser checks (headless Chromium, fake microphone).
// Usage: node scripts/stages.cjs <stage|all> [url] [outdir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const which = process.argv[2] ?? 'all';
const url = process.argv[3] ?? 'http://localhost:4173';
const outDir = process.argv[4] ?? 'test-results';
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

function wavBuf(samples, sr = 44100) {
  const n = samples.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return buf;
}
const sine = (f, sec, sr = 44100, a = 0.5) => Float32Array.from({ length: Math.round(sec * sr) }, (_, i) => a * Math.sin(2 * Math.PI * f * i / sr));
/** A 2-bar 120 BPM drum loop: kick on beats, noisy snare on 2 and 4, 8 hits per bar. */
function drumLoop(sr = 44100) {
  const bpm = 120, beats = 8, n = Math.round(beats * 60 / bpm * sr), x = new Float32Array(n);
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let b = 0; b < beats * 2; b++) {
    const s = Math.round(b * 0.25 * sr), kick = b % 4 === 0, snare = b % 4 === 2;
    for (let i = 0; i < sr * 0.18 && s + i < n; i++) {
      const t = i / sr, env = Math.exp(-t * (kick ? 18 : 30));
      x[s + i] += kick ? 0.9 * env * Math.sin(2 * Math.PI * (55 + 120 * Math.exp(-t * 40)) * t) : (snare ? 0.6 : 0.25) * env * rnd();
    }
  }
  return x;
}

async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['microphone'], ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('[data-testid=badge432]', { state: 'attached' });
  await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  return { ctx, page, errors };
}
const rms = (page) => page.evaluate(() => { const e = window.__432.engine; const b = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(b); let s = 0; for (const v of b) s += v * v; return Math.sqrt(s / b.length); });

const stages = {};

stages[1] = async (browser) => {
  const { page, errors } = await open(browser);
  // restart from different positions
  const positions = [0, 8, 20, 4];
  for (const pos of positions) {
    await page.evaluate((b) => { window.__432.engine.stop(b); window.__432.ui.set({ playhead: b }); }, pos);
    await page.click('[data-testid=play]');
    await page.waitForTimeout(700);
    const s = await page.evaluate(() => ({ beat: window.__432.engine.currentBeat(), playing: window.__432.engine.playing }));
    const lvl = await rms(page);
    ok(`Transport restarts from beat ${pos}`, s.playing && s.beat > pos && s.beat < pos + 3, `beat ${s.beat.toFixed(2)}, rms ${lvl.toFixed(3)}`);
    await page.click('[data-testid=stop]');
    await page.waitForTimeout(150);
  }
  // seek during playback: old voices released, playhead jumps
  await page.evaluate(() => window.__432.ui.set({ playhead: 0 }));
  await page.click('[data-testid=play]');
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__432.seekForTest(16));
  await page.waitForTimeout(300);
  const sk = await page.evaluate(() => ({ beat: window.__432.engine.currentBeat(), playing: window.__432.engine.playing }));
  ok('Seek while playing jumps and keeps playing', sk.playing && sk.beat >= 16 && sk.beat < 17.5, sk.beat.toFixed(2));
  await page.click('[data-testid=stop]');
  await page.waitForTimeout(250);
  const v = await page.evaluate(() => window.__432.engine.activeVoiceCount());
  ok('Stop after seek leaves no sounding voices', v === 0, `${v} voices`);
  // loop wraps
  await page.evaluate(() => { window.__432.commit((d) => { d.loop = { enabled: true, start: 4, end: 6 }; }); window.__432.engine.stop(4.5); window.__432.ui.set({ playhead: 4.5 }); });
  await page.click('[data-testid=play]');
  await page.waitForTimeout(1600); // > 1 loop length at 90 BPM (2 beats = 1.33 s)
  const lb = await page.evaluate(() => window.__432.engine.currentBeat());
  ok('Loop wraps back to the loop start', lb >= 4 && lb < 6, lb.toFixed(2));
  await page.click('[data-testid=stop]');
  await page.evaluate(() => window.__432.commit((d) => { d.loop.enabled = false; }));
  // live keyboard playing (computer keys)
  await page.evaluate(() => { const p = window.__432.getProject(); const k = p.tracks.find((t) => t.kind === 'synth'); window.__432.ui.set({ selectedTrackId: k.id, typing: true }); });
  await page.keyboard.down('j');
  await page.waitForTimeout(250);
  const kl = await rms(page);
  await page.keyboard.up('j');
  ok('Computer keyboard plays the selected instrument', kl > 0.003, `rms ${kl.toFixed(4)}`);
  const ref = await page.evaluate(() => window.__432.verifyReference());
  ok('MIDI note 69 measures 432 Hz (playback / export)', Math.abs(ref.playbackHz - 432) < 1 && Math.abs(ref.exportHz - 432) < 0.5, `${ref.playbackHz.toFixed(2)} / ${ref.exportHz.toFixed(2)} Hz`);
  ok('Stage 1: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
};

/** Add a track through the one “+ Add track” menu: kind is synth (Keys), bass, pad, drums, bells, sampler, audio (voice). */
async function addTrack(page, kind) {
  await page.click('[data-testid=add-track]');
  await page.click(`[data-testid=add-${kind}]`);
}

module.exports = { stages, open, ok, rms, wavBuf, sine, drumLoop, outDir, path, fs, addTrack };

if (require.main === module) {
  // later stages live in scripts/stages/*.cjs and register themselves
  const dir = path.join(__dirname, 'stages');
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).sort()) require(path.join(dir, f));
  (async () => {
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
    const list = which === 'all' ? Object.keys(stages) : which.split(',');
    for (const s of list) {
      console.log(`\n== Stage ${s} ==`);
      try { await stages[s](browser); } catch (e) { ok(`Stage ${s} script`, false, e.stack?.split('\n').slice(0, 3).join(' ')); }
    }
    await browser.close();
    const failed = results.filter((r) => !r.pass);
    console.log(`\n${results.length - failed.length}/${results.length} passed`);
    fs.writeFileSync(path.join(outDir, `stages-${which}.json`), JSON.stringify(results, null, 2));
    process.exit(failed.length ? 1 : 0);
  })();
}
