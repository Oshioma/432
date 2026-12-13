// Stage 44 (BUILD_PROGRESS Stage 58): per-drum pan and choke groups, the FX badge on grid rows, the drum effects
// grouped by kind with Reverb & Echo first, and the reverb effect called “Reverb”.
// Pan and choke are checked in the app's own export (left / right energy, the open hat's tail after a closed hat);
// the controls, badge and grouping are checked in the Drums page.
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[44] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.click('[data-testid=project-menu]'); await page.click('text=New empty project');
  await page.waitForFunction(() => window.__432.getProject().clips.length === 0);
  const idx = await H(page, () => {
    const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums');
    const f = (re) => t.drums.pads.findIndex((p) => re.test(p.name));
    return { kick: f(/kick/i), closed: f(/closed/i), open: f(/open/i), snare: f(/snare/i) };
  });

  // render the drum track with `hits` ([pad, step]) and pad changes; returns left / right samples
  const render = (hits, change) => H(page, async ({ hits, change }) => {
    const H = window.__432; const P = JSON.parse(JSON.stringify(H.getProject()));
    const t = P.tracks.find((x) => x.kind === 'drums');
    for (const [i, c] of Object.entries(change)) Object.assign(t.drums.pads[+i], c);
    const steps = t.drums.pads.map(() => Array(16).fill(0)); for (const [i, s] of hits) steps[i][s] = 1;
    P.clips = [{ id: 'c', type: 'drums', trackId: t.id, start: 0, length: 4, name: 'c', steps, patternOffset: 0 }];
    P.tracks.forEach((x) => { x.mute = x.id !== t.id; x.pan = 0; x.fx = { ...(x.fx || {}), sendReverb: 0, sendDelay: 0 }; }); P.loop.enabled = false; P.bpm = 120;
    const b = await H.renderProject(P, { from: 0, to: 2, tail: 0, limiter: false });
    const n = Math.round(1.2 * b.sampleRate);
    return { sr: b.sampleRate, l: Array.from(b.getChannelData(0).subarray(0, n)), r: Array.from(b.getChannelData(Math.min(1, b.numberOfChannels - 1)).subarray(0, n)) };
  }, { hits, change });
  const rms = (d, sr, a, b) => { let s = 0, n = 0; for (let k = Math.round(a * sr); k < Math.min(d.length, Math.round(b * sr)); k++) { s += d[k] * d[k]; n++; } return Math.sqrt(s / Math.max(1, n)); };

  // ---- pan
  const centre = await render([[idx.snare, 0]], {});
  const left = await render([[idx.snare, 0]], { [idx.snare]: { pan: -1 } });
  const right = await render([[idx.snare, 0]], { [idx.snare]: { pan: 0.6 } });
  const lr = (x) => rms(x.l, x.sr, 0, 0.4) / Math.max(1e-9, rms(x.r, x.sr, 0, 0.4));
  ok('Pan: a centred snare is even left / right, hard left is (almost) only in the left channel, 60 % right leans right',
    Math.abs(lr(centre) - 1) < 0.05 && lr(left) > 20 && lr(right) < 0.6 && lr(right) > 0.05,
    `L/R centre ${lr(centre).toFixed(2)} · left ${lr(left).toFixed(1)} · right ${lr(right).toFixed(2)}`);

  // ---- choke: open hat on 1, closed hat on step 3 (0.25 s)
  const both = [[idx.open, 0], [idx.closed, 2]];
  const ring = await render(both, { [idx.open]: { decay: 0.8, choke: 0 }, [idx.closed]: { choke: 0 } });
  const choked = await render(both, { [idx.open]: { decay: 0.8, choke: 1 }, [idx.closed]: { choke: 1 } });
  const otherGroup = await render(both, { [idx.open]: { decay: 0.8, choke: 1 }, [idx.closed]: { choke: 2 } });
  const tail = (x) => rms(x.l, x.sr, 0.36, 0.9);
  const before = (x) => rms(x.l, x.sr, 0.02, 0.24);
  ok('Choke: with Closed and Open Hat in one group the closed hat cuts the open hat’s tail; before the cut nothing changes; different groups don’t choke',
    tail(choked) < tail(ring) * 0.15 && Math.abs(before(choked) / before(ring) - 1) < 0.02 && Math.abs(tail(otherGroup) / tail(ring) - 1) < 0.05,
    `tail ${tail(ring).toExponential(2)} → ${tail(choked).toExponential(2)} (other group ${tail(otherGroup).toExponential(2)}) · before ×${(before(choked) / before(ring)).toFixed(3)}`);

  // ---- every built-in kit comes with its two hats in choke group 1; a fresh kit isn't "edited"; old pads (no choke saved) aren't either
  const kits = await H(page, () => {
    const t = window.__432.getProject().tracks.find((x) => x.kind === 'drums');
    const edited = window.__432.isKitEdited(t);
    const old = JSON.parse(JSON.stringify(t)); old.drums.pads.forEach((p) => delete p.choke);
    return { edited, oldEdited: window.__432.isKitEdited(old), kits: Object.entries(window.__432.DRUM_KITS).map(([k, f]) => [k, f().filter((p) => /hat/i.test(p.name)).map((p) => p.choke ?? '-').join('')]) };
  });
  const hatKits = kits.kits.filter(([, c]) => c.length);
  const defChoke = await render(both, { [idx.open]: { decay: 0.8 } });
  ok('Every built-in kit with hats has Closed + Open Hat in choke group 1 (so it chokes out of the box); a new kit and a song saved before choke groups count as unedited',
    hatKits.length >= 8 && hatKits.every(([, c]) => c === '11') && !kits.edited && !kits.oldEdited && tail(defChoke) < tail(ring) * 0.15,
    `${kits.kits.map(([k, c]) => `${k}:${c || 'no hats'}`).join(' · ')} · edited ${kits.edited}/${kits.oldEdited}`);

  // ---- UI: pan knob and choke select in Adjust
  await H(page, (i) => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums'); H.ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'clip', drumPad: i, drumFx: false, drumAdjust: true, fxTab: 'all' }); }, idx.open);
  await page.waitForSelector('[data-testid=pad-pan]');
  await page.locator('[data-testid=pad-pan] input[type=range]').fill('-0.5');
  const choke0 = await page.inputValue('[data-testid=pad-choke]');
  await page.selectOption('[data-testid=pad-choke]', '2');
  await page.selectOption('[data-testid=pad-choke]', '1');
  await H(page, (i) => window.__432.ui.set({ drumPad: i }), idx.closed);
  await page.selectOption('[data-testid=pad-choke]', '0');
  await page.selectOption('[data-testid=pad-choke]', '1');
  const pads = await H(page, () => JSON.parse(JSON.stringify(window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads)));
  const hint = await page.textContent('[data-testid=pad-adjust-panel]');
  ok('Adjust has Pan and Choke group: they set the drum, the hint names the other drum in the group',
    choke0 === '1' && pads[idx.open].pan === -0.5 && pads[idx.open].choke === 1 && pads[idx.closed].choke === 1 && !pads[idx.closed].pan && hint.includes(`cuts and is cut by: ${pads[idx.open].name}`),
    `open pan ${pads[idx.open].pan} choke ${pads[idx.open].choke} · closed choke ${pads[idx.closed].choke}`);
  await H(page, () => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  const undone = await H(page, (i) => window.__432.getProject().tracks.find((x) => x.kind === 'drums').drums.pads[i].choke ?? null, idx.closed);
  await page.keyboard.press('Control+Shift+z');

  // ---- FX badge
  const noBadge = await page.locator('[data-testid^=fxbadge-]').count();
  await H(page, (i) => window.__432.commit((d) => { const t = d.tracks.find((x) => x.kind === 'drums'); t.drums.pads[i].fx = [{ type: 'space', preset: 'Small Room', params: { size: 0.3, damp: 0.5, predelay: 10, mix: 0.3 }, on: true }, { type: 'drive', preset: 'x', params: {}, on: true }, { type: 'crush', preset: 'x', params: {}, on: false }]; }), idx.kick);
  await page.waitForSelector(`[data-testid=fxbadge-${idx.kick}]`);
  const badge = (await page.textContent(`[data-testid=fxbadge-${idx.kick}]`)).trim();
  const badgeTitle = await page.getAttribute(`[data-testid=fxbadge-${idx.kick}]`, 'title');
  await page.click(`[data-testid=fxbadge-${idx.kick}]`);
  await page.waitForSelector('[data-testid=pad-fx-panel]');
  const st = await H(page, () => { const u = window.__432.ui.get(); return { pad: u.drumPad, fx: u.drumFx }; });
  ok('A row whose drum has effects shows “FX 2” (switched-off ones not counted); clicking it picks that drum and opens its effects',
    noBadge === 0 && badge === 'FX 2' && /Reverb/.test(badgeTitle) && st.pad === idx.kick && st.fx === true && undone === 0,
    `${noBadge} badges before · “${badge}” “${badgeTitle}” · pad ${st.pad} fx ${st.fx} · undo choke → ${undone}`);

  // ---- grouped effects, Reverb first
  await page.click('[data-testid=fxtab-all]');
  const groups = await page.$$eval('[data-testid^=fxgroup-]', (els) => els.map((e) => [e.getAttribute('data-testid').slice(8), e.querySelector('.fxgrouphead')?.textContent ?? '', e.querySelectorAll('[data-testid^=fx-on-]').length]));
  const tabs = await page.$$eval('.fxtabs button', (els) => els.map((e) => e.textContent.trim()));
  const reverbLabel = (await page.textContent('[data-testid=fx-space] .fxhead b')).trim();
  const offH = await page.$eval('[data-testid=fx-tone]', (e) => e.getBoundingClientRect().height);
  ok('Effects are grouped under headings — Reverb & Echo first (Echo, Reverb), then Shape, Grit, Pitch, Movement — the reverb is called “Reverb”, off effects take one line',
    groups.map((g) => g[0]).join(',') === 'space,shape,grit,pitch,movement' && /^Reverb & Echo/.test(groups[0][1]) && groups[0][2] === 2 && groups.reduce((a, g) => a + g[2], 0) === 20
      && /^Reverb & Echo/.test(tabs[1]) && reverbLabel === 'Reverb' && offH < 48,
    `${groups.map((g) => `${g[1]}(${g[2]})`).join(' · ')} · tabs ${tabs.join(' | ')} · label ${reverbLabel} · off slot ${Math.round(offH)} px`);
  await page.click('[data-testid=fxtab-space]');
  const spaceOnly = await page.$$eval('[data-testid^=fx-on-]', (els) => els.map((e) => e.getAttribute('data-testid').slice(6)));
  const headInTab = await page.locator('.fxgrouphead').count();
  ok('The Reverb & Echo tab shows just Echo and Reverb (no heading needed)', spaceOnly.join(',') === 'echo,space' && headInTab === 0, spaceOnly.join(','));
  await page.screenshot({ path: require('path').join(process.argv[4] ?? '/tmp/claude-0/s/067055714671/scratchpad/tr', 'stage44-drum-fx.png') });

  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
