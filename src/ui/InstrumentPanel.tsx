import React, { useState } from 'react';
import { commit } from '../store/projectStore';
import { toast } from '../store/ui';
import * as C from '../app/controller';
import { DRUM_KITS, SYNTH_PRESETS } from '../core/project';
import { getDecoded, estimateBufferPitch } from '../audio/assets';
import { getEngine } from '../audio/engine';
import { noteName, CENTS_440_TO_432 } from '../core/tuning';
import { trackStatus } from '../core/tuningStatus';
import type { PitchEstimate, SamplerParams, SynthParams, Track } from '../core/types';
import { FilePick, Knob, StatusChip, fmtCents } from './common';
import { PadSettings } from './StepSequencer';
import { SlicerPanel } from './SlicerPanel';

function SynthPanel({ t }: { t: Track }) {
  const s = t.synth!;
  const upd = (fn: (p: SynthParams) => void, key: string) => commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x?.synth) fn(x.synth as SynthParams); }, { coalesce: `${key}-${t.id}` });
  const waves: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];
  return (
    <>
      <div className="box">
        <h4>Preset</h4>
        <select value={s.preset in SYNTH_PRESETS ? s.preset : ''} onChange={(e) => C.setSynthPreset(t.id, e.target.value)} data-testid="synth-preset">
          {!(s.preset in SYNTH_PRESETS) && <option value="">Custom</option>}
          {Object.keys(SYNTH_PRESETS).map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <label className="row small">Osc 1 <select value={s.wave} onChange={(e) => upd((p) => { p.wave = e.target.value as OscillatorType; p.preset = 'Custom'; }, 'w1')}>{waves.map((w) => <option key={w}>{w}</option>)}</select></label>
        <label className="row small">Osc 2 <select value={s.wave2} onChange={(e) => upd((p) => { p.wave2 = e.target.value as SynthParams['wave2']; p.preset = 'Custom'; }, 'w2')}>{['none', ...waves].map((w) => <option key={w}>{w}</option>)}</select></label>
      </div>
      <div className="box">
        <h4>Oscillators</h4>
        <Knob label="Osc 2 mix" min={0} max={1} value={s.mix2} onChange={(v) => upd((p) => { p.mix2 = v; }, 'mix2')} />
        <Knob label="Detune" min={-50} max={50} step={1} value={s.detune2} fmt={(v) => `${v} ¢`} onChange={(v) => upd((p) => { p.detune2 = v; }, 'det')} />
        <Knob label="Octave" min={-2} max={2} step={1} value={s.octave2} fmt={(v) => `${v > 0 ? '+' : ''}${v}`} onChange={(v) => upd((p) => { p.octave2 = v; }, 'oct')} />
        <Knob label="Sub" min={0} max={1} value={s.sub} onChange={(v) => upd((p) => { p.sub = v; }, 'sub')} />
      </div>
      <div className="box">
        <h4>Filter</h4>
        <Knob label="Cutoff" min={60} max={20000} step={10} value={s.cutoff} fmt={(v) => `${Math.round(v)} Hz`} onChange={(v) => upd((p) => { p.cutoff = v; }, 'cut')} />
        <Knob label="Reso" min={0.0001} max={15} step={0.1} value={s.resonance} onChange={(v) => upd((p) => { p.resonance = v; }, 'res')} />
        <Knob label="Env amt" min={0} max={8000} step={10} value={s.filterEnv} fmt={(v) => `${Math.round(v)} Hz`} onChange={(v) => upd((p) => { p.filterEnv = v; }, 'fenv')} />
      </div>
      <div className="box">
        <h4>Amp envelope</h4>
        <Knob label="Attack" min={0.001} max={3} step={0.001} value={s.attack} fmt={(v) => `${v.toFixed(3)} s`} onChange={(v) => upd((p) => { p.attack = v; }, 'a')} />
        <Knob label="Decay" min={0.01} max={4} value={s.decay} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.decay = v; }, 'd')} />
        <Knob label="Sustain" min={0} max={1} value={s.sustain} onChange={(v) => upd((p) => { p.sustain = v; }, 's')} />
        <Knob label="Release" min={0.01} max={5} value={s.release} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.release = v; }, 'r')} />
        <Knob label="Level" min={0} max={1} value={s.gain} onChange={(v) => upd((p) => { p.gain = v; }, 'g')} />
      </div>
    </>
  );
}

function SamplerPanel({ t }: { t: Track }) {
  const s = t.sampler!;
  const [est, setEst] = useState<PitchEstimate | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const upd = (fn: (p: SamplerParams) => void, key?: string) => commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x?.sampler) fn(x.sampler as SamplerParams); }, { coalesce: key ? `${key}-${t.id}` : undefined });
  const detect = async () => {
    if (!s.assetId) return;
    setBusy(true);
    try { setEst(await estimateBufferPitch(await getDecoded(s.assetId))); }
    catch (e) { toast((e as Error).message, 'error'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <div className="box" style={{ minWidth: 300 }}>
        <h4>Sample</h4>
        <div className="row">
          <span className="small">{s.assetId ? s.sampleName : 'No sample loaded'}</span>
          <FilePick accept="audio/*" onFiles={(f) => void C.loadSamplerSample(t.id, f[0]).catch((e) => toast(e.message, 'error'))}>{s.assetId ? 'Replace…' : 'Load sample…'}</FilePick>
        </div>
        <label className="row small">Root note
          <select value={s.rootNote} onChange={(e) => upd((p) => { p.rootNote = parseInt(e.target.value); p.rootConfirmed = true; })}>
            {Array.from({ length: 97 }, (_, i) => i + 12).map((n) => <option key={n} value={n}>{noteName(n)}</option>)}
          </select>
        </label>
        <label className="row small">Source tuning
          <select value={s.sourceTuning} onChange={(e) => upd((p) => { p.sourceTuning = e.target.value as SamplerParams['sourceTuning']; })}>
            <option value="unknown">Unknown</option><option value="432">432 Hz</option><option value="440">440 Hz (retuned {fmtCents(CENTS_440_TO_432)})</option>
          </select>
        </label>
        <Knob label="Fine" min={-50} max={50} step={0.5} value={s.fineCents} fmt={fmtCents} onChange={(v) => upd((p) => { p.fineCents = v; }, 'fine')} />
        <span className="small faint">The sample's root + fine cents describe how it was recorded; played keys land on the 432 grid.</span>
        <div className="row"><button disabled={!s.assetId || busy} onClick={() => void detect()}>{busy ? 'Analysing…' : 'Detect root'}</button></div>
        {est === null && <span className="small dim">No clear single pitch found — set the root and tuning yourself.</span>}
        {est && (
          <div className="small col" style={{ gap: 4 }}>
            <span>≈ {est.freqHz.toFixed(2)} Hz · {noteName(est.nearestNote)} · {fmtCents(est.centsFrom440)} vs 440 · {fmtCents(est.centsFrom432)} vs 432{est.likely ? ` → likely ${est.likely} Hz` : ' → inconclusive'}</span>
            <div className="row">
              <button onClick={() => { upd((p) => { p.rootNote = est.nearestNote; p.sourceTuning = est.likely ?? 'unknown'; p.fineCents = 0; p.rootConfirmed = true; }); setEst(undefined); }}>Use {noteName(est.nearestNote)}{est.likely ? ` @ ${est.likely} Hz` : ''}</button>
              <button onClick={() => setEst(undefined)}>Dismiss</button>
            </div>
          </div>
        )}
      </div>
      <div className="box">
        <h4>Envelope</h4>
        <Knob label="Attack" min={0.001} max={2} step={0.001} value={s.attack} fmt={(v) => `${v.toFixed(3)} s`} onChange={(v) => upd((p) => { p.attack = v; }, 'a')} />
        <Knob label="Release" min={0.01} max={4} value={s.release} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.release = v; }, 'r')} />
        <Knob label="Level" min={0} max={1.5} value={s.gain} onChange={(v) => upd((p) => { p.gain = v; }, 'g')} />
      </div>
    </>
  );
}

export function InstrumentPanel({ t }: { t: Track }) {
  const [pad, setPad] = useState(0);
  return (
    <div className="inst">
      <div className="box" style={{ minWidth: 220 }}>
        <h4>{t.name}</h4>
        <StatusChip s={trackStatus(t)} />
        <span className="small dim" style={{ maxWidth: 260 }}>{trackStatus(t).detail}</span>
        {t.kind !== 'audio' && <span className="small faint">Play with the computer keyboard (A W S E D F T G Y H U J K) or a MIDI controller. Double-click the track lane to add a clip.</span>}
        {t.kind !== 'audio' && <button onClick={() => { const e = getEngine(); void e.noteOn(t.id, t.kind === 'drums' ? 0 : 69, 0.8); setTimeout(() => e.noteOff(t.id, t.kind === 'drums' ? 0 : 69), 500); }}>▶ Test {t.kind === 'drums' ? 'kick' : 'A4 (432 Hz)'}</button>}
      </div>
      {t.kind === 'synth' && <SynthPanel t={t} />}
      {t.kind === 'sampler' && <SamplerPanel t={t} />}
      {t.kind === 'drums' && (
        <div className="box">
          <h4>Pads</h4>
          <div className="kitbar">
            <label className="row">Kit
              <select data-testid="kit-select" value={t.drums!.kit?.provenance === 'synthesized' ? t.drums!.kit.name : ''} onChange={(e) => { if (e.target.value) C.setDrumKit(t.id, e.target.value); }}>
                {!(t.drums!.kit?.provenance === 'synthesized') && <option value="">{t.drums!.kit?.name ?? 'Electronic'}</option>}
                {Object.keys(DRUM_KITS).map((k) => <option key={k}>{k}</option>)}
              </select>
            </label>
            <FilePick accept=".zip,application/zip" onFiles={(f) => void C.loadSamplePack(f[0], t.id)} title="Load a sample pack (.zip with pack.json — see docs/SAMPLE_PACKS.md)">Load sample pack…</FilePick>
            <span className="faint" data-testid="kit-provenance" title={t.drums!.kit?.license ?? ''}>
              {t.drums!.kit ? `${t.drums!.kit.name} · ${t.drums!.kit.provenance}${t.drums!.kit.author ? ' · ' + t.drums!.kit.author : ''}${t.drums!.kit.license ? ' · ' + t.drums!.kit.license : ''}` : 'Electronic · synthesized'}
            </span>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', maxWidth: 420 }}>
            {t.drums!.pads.map((p, i) => <button key={p.id} className={pad === i ? 'on' : ''} onClick={() => { setPad(i); void getEngine().noteOn(t.id, i, 0.9); }}>{p.name}</button>)}
          </div>
          <PadSettings track={t} index={pad} />
        </div>
      )}
      {t.kind === 'drums' && <SlicerPanel t={t} />}
      {t.kind === 'audio' && <div className="box"><h4>Audio track</h4><span className="small dim">Arm (●) and press Record to capture the microphone, or drop audio files onto the lane.</span></div>}
    </div>
  );
}
