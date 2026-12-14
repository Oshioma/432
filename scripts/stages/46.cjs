// Stage 46 (BUILD_PROGRESS Stage 64): MIDI octave −/+ and a readout of what the keyboard sends. Some keyboards' own
// octave buttons don't change the notes they send (or send something else); the 🎹 pill now shifts notes from the
// MIDI keyboard on melodic tracks (drum pads stay on their keys; every octave plays the kit) and shows the last message in words.
// MIDI is simulated through the app's own handler (no hardware in the test browser).
const { stages, open, ok } = require('../stages.cjs');
const H = (page, fn, arg) => page.evaluate(fn, arg);

stages[46] = async (browser) => {
  const { page, errors } = await open(browser);
  await page.mouse.click(700, 300);
  await H(page, () => { localStorage.removeItem('432.midiOctave'); window.__432.C.setMidiOctave(0); window.__432.ui.set({ midiStatus: 'MIDI: Keystation Mini 32' }); });
  await page.waitForSelector('[data-testid=midi-status]');

  // the pitch the selected track sounds for a MIDI key
  const pitch = (note) => H(page, async (note) => {
    const H = window.__432, e = H.engine;
    H.C.handleMidi({ type: 'on', note, velocity: 0.9 });
    await new Promise((r) => setTimeout(r, 350));
    const a = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(a);
    H.C.handleMidi({ type: 'off', note, velocity: 0 }); await new Promise((r) => setTimeout(r, 450));
    const sr = e.ctx.sampleRate; let best = 0, bl = 0;
    for (let lag = Math.floor(sr / 2000); lag < Math.floor(sr / 40); lag++) { let s = 0; for (let i = 0; i < a.length - lag; i++) s += a[i] * a[i + lag]; if (s > best) { best = s; bl = lag; } }
    return bl ? sr / bl : 0;
  }, note);
  await H(page, () => { const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'synth' && /keys/i.test(x.name)) ?? H.getProject().tracks.find((x) => x.kind === 'synth'); H.ui.set({ selectedTrackId: t.id }); H.commit((d) => d.tracks.forEach((x) => { x.armed = x.id === t.id; })); });

  const base = await pitch(60);
  await page.click('[data-testid=midi-oct-up]');
  const up = await pitch(60), label = (await page.textContent('[data-testid=midi-oct]')).trim();
  const last = (await page.textContent('[data-testid=midi-last]')).trim();
  await page.click('[data-testid=midi-oct-down]'); await page.click('[data-testid=midi-oct-down]');
  const down = await pitch(60);
  ok('MIDI octave: + plays the same key an octave up (double the pitch), − an octave down; the pill shows “Oct +1” and the note it became',
    Math.abs(up / base - 2) < 0.06 && Math.abs(base / down - 2) < 0.06 && label === 'Oct +1' && /Note C4 \(60\) → C5/.test(last),
    `${base.toFixed(1)} Hz → +1 ${up.toFixed(1)} Hz, −1 ${down.toFixed(1)} Hz · “${label}” · “${last}”`);

  // a key held while the octave changes still stops (no stuck note)
  const stuck = await H(page, async () => {
    const H = window.__432, e = H.engine;
    const lvl = () => { const a = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(a); let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // a normal press and release, for comparison (the sound's own release tail)
    H.C.setMidiOctave(0); H.C.handleMidi({ type: 'on', note: 64, velocity: 0.9 }); await wait(300); H.C.handleMidi({ type: 'off', note: 64, velocity: 0 });
    await wait(2500); const normal = lvl(); await wait(1500);
    H.C.handleMidi({ type: 'on', note: 64, velocity: 0.9 }); await wait(300);
    H.C.setMidiOctave(2); H.C.handleMidi({ type: 'off', note: 64, velocity: 0 });
    await wait(2500);
    return { level: lvl(), normal, held: H.C.heldNoteCount() };
  });
  // kept on this device
  await page.reload(); await page.waitForFunction(() => window.__432?.getProject()?.clips.length > 0);
  const kept = await H(page, () => window.__432.ui.get().midiOctave);
  ok('A key held while the octave changes still stops when lifted; the MIDI octave is remembered on this device',
    stuck.held === 0 && stuck.level <= stuck.normal * 1.5 + 0.005 && kept === 2, `held ${stuck.held} · level after release ${stuck.level.toFixed(4)} (normal release ${stuck.normal.toFixed(4)}) · after reload Oct ${kept}`);

  // drums: pads stay on their keys whatever the MIDI octave
  await page.mouse.click(700, 300);
  const drum = await H(page, async () => {
    const H = window.__432; const t = H.getProject().tracks.find((x) => x.kind === 'drums');
    H.ui.set({ selectedTrackId: t.id, midiStatus: 'MIDI: Keystation Mini 32' }); H.commit((d) => d.tracks.forEach((x) => { x.armed = x.id === t.id; }));
    const e = H.engine; const peak = async () => { let m = 0; for (let i = 0; i < 8; i++) { const a = new Float32Array(e.analyser.fftSize); e.analyser.getFloatTimeDomainData(a); for (const v of a) m = Math.max(m, Math.abs(v)); await new Promise((r) => setTimeout(r, 30)); } return m; };
    H.C.handleMidi({ type: 'on', note: 36, velocity: 0.9 }); const k = await peak(); H.C.handleMidi({ type: 'off', note: 36, velocity: 0 });
    await new Promise((r) => setTimeout(r, 600));
    // a small keyboard's keys sit higher up: every octave plays the kit (C = first drum, C# the second …)
    const hi = [];
    for (const n of [48, 60, 61, 72]) {
      H.C.handleMidi({ type: 'on', note: n, velocity: 0.9 }); const pk = await peak(); const said = H.ui.get().midiLast; H.C.handleMidi({ type: 'off', note: n, velocity: 0 });
      hi.push({ n, pk: +pk.toFixed(3), said }); await new Promise((r) => setTimeout(r, 500));
    }
    return { kick: k, oct: H.ui.get().midiOctave, hi, first: t.drums.pads[0].name, second: t.drums.pads[1].name };
  });
  ok('On a drum track the MIDI octave doesn’t move the pads: the kick key still plays the kick', drum.oct === 2 && drum.kick > 0.05, `oct ${drum.oct} · kick peak ${drum.kick.toFixed(3)}`);
  ok('Drums play from any octave of the keyboard (C3, C4, C5 = the first drum, C#4 = the second) and the pill says which drum',
    drum.hi.every((h) => h.pk > 0.05) && drum.hi.filter((h) => h.n % 12 === 0).every((h) => h.said.includes(`→ ${drum.first}`)) && drum.hi.find((h) => h.n === 61).said.includes(`→ ${drum.second}`),
    JSON.stringify(drum.hi));

  // other messages are shown in words (to see what a keyboard button sends)
  await page.waitForSelector('[data-testid=midi-status]');
  await H(page, () => window.__432.C.handleMidi({ type: 'other', text: 'Control 102 = 127' }));
  const other = (await page.textContent('[data-testid=midi-last]')).trim();
  ok('A knob or button that sends something other than a note shows up in the pill (e.g. “Control 102 = 127”)', other === 'Control 102 = 127', other);
  await H(page, () => window.__432.C.setMidiOctave(0));

  ok('No page errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
};
