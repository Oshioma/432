import React from 'react';
import { useStore } from '../lib/createStore';
import { ui } from '../store/ui';
import * as C from '../app/controller';
import { useDraft } from '../lib/draft';
import { CENTS_440_TO_432 } from '../core/tuning';
import { Dialog } from './common';

/** Export: mix WAV, time-aligned stems (dry / processed), Standard MIDI File. Choices survive a refresh. */
export function ExportDialog() {
  const busy = useStore(ui, (s) => s.exporting);
  const [sr, setSr] = useDraft('export:sr', '44100');
  const [bits, setBits] = useDraft('export:bits', '24');
  const [mode, setMode] = useDraft('export:stems', 'processed');
  const close = () => ui.set({ dialog: null });
  const o = { sampleRate: parseInt(sr) || 44100, bitDepth: (bits === '16' ? 16 : 24) as 16 | 24 };
  return (
    <Dialog title="Export" onClose={close}>
      <div className="col" style={{ gap: 10 }}>
        <div className="row gap small">
          <label className="row">Sample rate
            <select value={sr} onChange={(e) => setSr(e.target.value)} data-testid="exp-sr"><option value="44100">44.1 kHz</option><option value="48000">48 kHz</option></select>
          </label>
          <label className="row">Bit depth
            <select value={bits} onChange={(e) => setBits(e.target.value)} data-testid="exp-bits"><option value="16">16-bit</option><option value="24">24-bit</option></select>
          </label>
        </div>
        <section className="box">
          <h4>Stereo mix (WAV)</h4>
          <span className="small dim">Everything you hear: arrangement, trims, fades, automation, mute/solo, mixer, shared reverb/delay and the
            master limiter, rendered with the same engine as playback. The reverb/delay tail after the last note is included.
            The file is tagged “A4 = 432 Hz”.</span>
          <button className="primary" disabled={busy} data-testid="exp-wav" onClick={() => void C.exportSong(o)}>Export mix WAV</button>
        </section>
        <section className="box">
          <h4>Stems (zip of WAVs)</h4>
          <span className="small dim">One file per track, all starting at bar 1 with identical length so they line up in any DAW.</span>
          <label className="row small"><input type="radio" name="stems" checked={mode === 'processed'} onChange={() => setMode('processed')} data-testid="exp-processed" />
            Processed — each track with its own share of the shared reverb/delay; stems add up to the mix before the limiter.</label>
          <label className="row small"><input type="radio" name="stems" checked={mode === 'dry'} onChange={() => setMode('dry')} data-testid="exp-dry" />
            Dry — channel strip only (EQ, compressor, fader, pan, automation) plus one separate “FX returns” stem with the shared reverb/delay.</label>
          <span className="small faint">Mute/solo is ignored for stems (every stem is complete); a README in the zip lists what was muted.</span>
          <button disabled={busy} data-testid="exp-stems" onClick={() => void C.exportStems(mode === 'dry' ? 'dry' : 'processed', o)}>Export stems</button>
        </section>
        <section className="box">
          <h4>MIDI (Standard MIDI File)</h4>
          <span className="small dim">Notes and drum hits as played (sections, swing and trims applied) with tempo, section markers and tuning
            data. Audio clips are not MIDI — export them as stems.</span>
          <div className="row gap">
            <button disabled={busy} data-testid="exp-midi" onClick={() => C.exportMidi()}>Export MIDI</button>
            <button className="ghost" onClick={() => ui.set({ dialog: 'midi-tuning' })}>How to open it at 432 Hz…</button>
          </div>
        </section>
      </div>
    </Dialog>
  );
}

export function MidiTuningDialog() {
  const c = CENTS_440_TO_432.toFixed(2);
  return (
    <Dialog title="Opening the MIDI file at A4 = 432 Hz" onClose={() => ui.set({ dialog: null })}>
      <div className="col small" style={{ gap: 8 }} data-testid="midi-tuning">
        <p>MIDI files store note numbers, not frequencies. Note 69 is “A4”; whether it sounds at 432 Hz depends on the instrument
          playing it. 432 Studio's file carries the tuning as a text/marker event (“A4 = 432 Hz”), an MTS master-fine-tuning
          SysEx and an RPN fine-tune of <b>{c} cents</b> on every channel — hardware synths and some plug-ins follow these, but
          most DAWs ignore them for their own instruments. Set it yourself:</p>
        <table><tbody>
          <tr><td><b>Logic Pro</b></td><td>File → Project Settings → Tuning → Software Instrument Pitch: <b>{c} cents</b> (shown as 432.0 Hz).</td></tr>
          <tr><td><b>Ableton Live</b></td><td>Live 12: load a tuning system with reference A4 = 432 Hz (Tuning in the Control Bar); earlier versions: set each instrument's Detune to {c} ct.</td></tr>
          <tr><td><b>FL Studio, Cubase, Reaper, others</b></td><td>Set each instrument's master tune / reference to <b>432 Hz</b> (or fine-tune {c} cents). There is usually no single project-wide setting.</td></tr>
          <tr><td><b>Hardware synths</b></td><td>Most honour the RPN fine-tune or MTS master tuning in the file; if not, set Master Tune to 432 Hz.</td></tr>
        </tbody></table>
        <p className="faint">Menu names vary between versions; the number to enter is always 432 Hz or {c} cents.</p>
        <p className="dim">Drums: unpitched kit pieces are mapped to General MIDI drum notes on channel 10; they have no tuning. Pitched pads use their
          root note. Tempo, time signature and section names are included as markers.</p>
        <p className="dim">Back in 432 Studio, importing the file plays every note on the 432 Hz grid automatically.</p>
      </div>
    </Dialog>
  );
}
