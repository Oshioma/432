import React, { useState } from 'react';
import { useStore } from '../lib/createStore';
import { commit } from '../store/projectStore';
import { ui } from '../store/ui';
import { getEngine } from '../audio/engine';
import * as C from '../app/controller';
import { noteName, midiToFreq, centsToRatio } from '../core/tuning';
import type { DrumClip, DrumPad, Track } from '../core/types';
import { FilePick, Knob, StatusChip } from './common';
import { trackStatus } from '../core/tuningStatus';

export function PadSettings({ track, index }: { track: Track; index: number }) {
  const pad = track.drums!.pads[index];
  if (!pad) return null;
  const upd = (fn: (p: DrumPad) => void, key?: string) =>
    commit((d) => { const p = d.tracks.find((t) => t.id === track.id)?.drums?.pads[index]; if (p) fn(p as DrumPad); }, { coalesce: key });
  const pitchedAllowed = pad.voice !== 'clap' && pad.voice !== 'hat' && pad.voice !== 'openhat' && pad.voice !== 'shaker';
  return (
    <div className="col padpanel">
      <div className="row"><b>{pad.name}</b><span className="faint small">{pad.voice === 'sample' ? 'sample pad' : `synth ${pad.voice}`}</span></div>
      <label className="row small">
        <input type="checkbox" checked={pad.pitched} disabled={!pitchedAllowed && pad.voice !== 'sample'} onChange={(e) => upd((p) => { p.pitched = e.target.checked; })} />
        Pitched (follows 432 tuning)
      </label>
      {!pad.pitched && <span className="small faint">Unpitched — plays as designed/recorded.</span>}
      {pad.pitched && (
        <>
          <label className="row small">Root note
            <select value={pad.rootNote} onChange={(e) => upd((p) => { p.rootNote = parseInt(e.target.value); })}>
              {Array.from({ length: 61 }, (_, i) => i + 24).map((n) => <option key={n} value={n}>{noteName(n)}</option>)}
            </select>
            <span className="faint mono">{pad.voice === 'sample' ? '' : `${(midiToFreq(pad.rootNote) * centsToRatio(pad.tuneCents)).toFixed(2)} Hz`}</span>
          </label>
          <Knob label="Tune" min={-100} max={100} step={1} value={pad.tuneCents} fmt={(v) => `${v > 0 ? '+' : ''}${v} ¢`} onChange={(v) => upd((p) => { p.tuneCents = v; }, `tune-${pad.id}`)} />
          {pad.voice === 'sample' && (
            <label className="row small">Sample source
              <select value={pad.sourceTuning} onChange={(e) => upd((p) => { p.sourceTuning = e.target.value as DrumPad['sourceTuning']; })}>
                <option value="unknown">Unknown</option><option value="432">432 Hz</option><option value="440">440 Hz (convert)</option>
              </select>
            </label>
          )}
        </>
      )}
      <Knob label="Level" min={0} max={1.5} value={pad.gain} onChange={(v) => upd((p) => { p.gain = v; }, `g-${pad.id}`)} />
      {pad.voice !== 'sample' && <Knob label="Decay" min={0.02} max={2} value={pad.decay} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.decay = v; }, `d-${pad.id}`)} />}
      <div className="row">
        <FilePick accept="audio/*" onFiles={(f) => void C.loadPadSample(track.id, index, f[0])}>Load sample…</FilePick>
        <button onClick={() => void getEngine().noteOn(track.id, index, 0.9)}>▶ Hit</button>
      </div>
    </div>
  );
}

export function StepSequencer({ clip, track }: { clip: DrumClip; track: Track }) {
  const [padSel, setPadSel] = useState(0);
  const playhead = useStore(ui, (s) => s.playhead);
  const playing = useStore(ui, (s) => s.playing);
  const pads = track.drums!.pads;
  const rel = playhead - clip.start;
  const cur = playing && rel >= 0 && rel < clip.length ? (((Math.floor((rel + clip.patternOffset) / 0.25) % 16) + 16) % 16) : -1;
  const setStep = (pad: number, step: number, v: number) =>
    commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c?.type === 'drums') { while (c.steps.length < pads.length) c.steps.push(new Array(16).fill(0)); c.steps[pad][step] = v; } });
  return (
    <div className="steps">
      <div className="col">
        <div className="row small"><b>Step sequencer</b><span className="faint">· {clip.name} · 16 steps repeat across the clip · Shift-click for soft hits</span><StatusChip s={trackStatus(track)} /></div>
        <table>
          <tbody>
            {pads.map((pad, i) => (
              <tr key={pad.id}>
                <td className="padname">
                  <span className={`padsel ${padSel === i ? 'on' : ''}`} onClick={() => { setPadSel(i); void getEngine().noteOn(track.id, i, 0.9); }}>
                    {pad.name}{pad.pitched ? <span className="faint small"> · {noteName(pad.rootNote)}</span> : ''}
                  </span>
                </td>
                {Array.from({ length: 16 }, (_, s) => {
                  const v = clip.steps[i]?.[s] ?? 0;
                  return (
                    <td key={s}>
                      <button className={`cell ${s % 4 === 0 ? 'beat' : ''} ${v > 0 ? 'v' : ''} ${cur === s ? 'cur' : ''}`} style={v > 0 ? { opacity: 0.35 + 0.65 * v } : undefined}
                        data-testid={`step-${i}-${s}`} title={v > 0 ? `velocity ${Math.round(v * 100)}%` : 'off'}
                        onClick={(e) => setStep(i, s, v > 0 && !e.shiftKey ? 0 : e.shiftKey ? (v === 0 ? 0.5 : v > 0.4 ? 0.25 : 0) : 1)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row small">
          <button onClick={() => commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c?.type === 'drums') c.steps = c.steps.map((r) => r.map(() => 0)); })}>Clear pattern</button>
          <label className="row">Clip length (bars)
            <input type="number" min={1} max={256} value={clip.length / 4} onChange={(e) => { const v = parseFloat(e.target.value); if (v > 0) commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c) c.length = v * 4; }, { coalesce: `len-${clip.id}` }); }} />
          </label>
        </div>
      </div>
      <PadSettings track={track} index={padSel} />
    </div>
  );
}
