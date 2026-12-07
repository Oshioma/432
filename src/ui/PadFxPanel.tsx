import React from 'react';
import { commit, projectStore } from '../store/projectStore';
import { getEngine } from '../audio/engine';
import { FX_DEFS, FX_TYPES, MAX_PAD_FX, fmtParam, newFx, param, withPreset } from '../core/padFx';
import { songTonic } from '../core/drumPitch';
import { noteName } from '../core/tuning';
import type { DrumPad, PadFx, PadFxType, Track } from '../core/types';
import { Knob } from './common';

/** Drums page › FX: up to 3 effects on the chosen drum, each with presets and knobs. */
export function PadFxPanel({ track, index, pad }: { track: Track; index: number; pad: DrumPad }) {
  const list = pad.fx ?? [];
  const hit = () => setTimeout(() => void getEngine().noteOn(track.id, index, 0.9), 30);
  const edit = (fn: (fx: PadFx[]) => void, coalesce?: string) =>
    commit((d) => {
      const p = d.tracks.find((t) => t.id === track.id)?.drums?.pads[index] as DrumPad | undefined;
      if (!p) return;
      const fx = (p.fx ?? []) as PadFx[];
      fn(fx);
      if (fx.length) p.fx = fx; else delete p.fx;
    }, coalesce ? { coalesce } : undefined);
  const add = (type: PadFxType) => {
    const proj = projectStore.get().project!;
    const n = pad.pitched ? pad.rootNote : 60 + songTonic(proj); // tuned effects start on the drum's note, or the song key
    edit((fx) => { if (fx.length < MAX_PAD_FX) fx.push(newFx(type, n)); });
    hit();
  };
  return (
    <div className="col padfx" data-testid="pad-fx-panel">
      {list.map((fx, i) => {
        const def = FX_DEFS[fx.type];
        return (
          <div key={i} className={`fxslot ${fx.on === false ? 'off' : ''}`} data-testid={`fx-${i}`}>
            <div className="row fxhead">
              <b>{def.label}</b>
              <select data-testid={`fx-preset-${i}`} value={fx.preset} title="Preset"
                onChange={(e) => { edit((l) => { l[i] = withPreset(l[i], e.target.value); }); hit(); }}>
                {!fx.preset && <option value="">Custom</option>}
                {def.presets.map((p) => <option key={p.name}>{p.name}</option>)}
              </select>
              <label className="row small" title="Turn this effect off without losing its settings">
                <input type="checkbox" data-testid={`fx-on-${i}`} checked={fx.on !== false} onChange={(e) => edit((l) => { l[i] = { ...l[i], on: e.target.checked }; })} />On
              </label>
              <span style={{ marginLeft: 'auto' }} />
              {i > 0 && <button className="ghost" title="Move earlier in the chain" onClick={() => edit((l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; })}>↑</button>}
              <button className="ghost" data-testid={`fx-remove-${i}`} title={`Remove ${def.label}`} onClick={() => edit((l) => { l.splice(i, 1); })}>×</button>
            </div>
            <span className="small faint">{def.desc}</span>
            {def.params.map((d) => {
              const v = param(fx, d.key);
              const set = (nv: number) => edit((l) => { l[i] = { ...l[i], preset: '', params: { ...l[i].params, [d.key]: nv } }; }, `fx-${pad.id}-${i}-${d.key}`);
              if (d.kind === 'choice' || d.kind === 'note') {
                return (
                  <label key={d.key} className="row small fxchoice">{d.label}
                    <select data-testid={`fx-${i}-${d.key}`} value={Math.round(v)} onChange={(e) => { set(parseInt(e.target.value)); hit(); }}>
                      {d.kind === 'note'
                        ? Array.from({ length: d.max - d.min + 1 }, (_, k) => d.min + k).map((n) => <option key={n} value={n}>{noteName(n)}</option>)
                        : d.options!.map((o, k) => <option key={o} value={k}>{o}</option>)}
                    </select>
                    {d.kind === 'note' && <span className="faint mono">{fmtParam(d, v).split(' · ')[1]} · on 432</span>}
                  </label>
                );
              }
              return <Knob key={d.key} label={d.label} min={d.min} max={d.max} step={d.step} value={v} fmt={(x) => fmtParam(d, x)} onChange={set} />;
            })}
          </div>
        );
      })}
      <div className="row small">
        <select data-testid="fx-add" value="" disabled={list.length >= MAX_PAD_FX} onChange={(e) => { if (e.target.value) add(e.target.value as PadFxType); }}
          title={list.length >= MAX_PAD_FX ? `Up to ${MAX_PAD_FX} effects per drum` : 'Add an effect to this drum'}>
          <option value="">{list.length >= MAX_PAD_FX ? `${MAX_PAD_FX} effects (the most per drum)` : '+ Add effect…'}</option>
          {FX_TYPES.map((t) => <option key={t} value={t}>{FX_DEFS[t].label} — {FX_DEFS[t].desc}</option>)}
        </select>
        <span className="faint">Effects stay with this drum when you pick another sound, and are saved with it to Custom.</span>
      </div>
    </div>
  );
}
