import React from 'react';
import { commit, projectStore } from '../store/projectStore';
import { getEngine } from '../audio/engine';
import { FX_DEFS, FX_TYPES, basePreset, defaultParam, fmtParam, intensity, isEdited, newFx, param, resetFx, withPreset } from '../core/padFx';
import { songTonic } from '../core/drumPitch';
import { noteName } from '../core/tuning';
import type { DrumPad, PadFx, PadFxType, Track } from '../core/types';
import { Knob, ResetButton } from './common';

/**
 * Drums page › FX: every effect is listed, each off until switched on; the ones on run top to bottom on every hit.
 * An effect that is on shows its preset menu, an Intensity dial (blend with what goes in) and its own dials; every
 * dial and menu has ↺ back to its default (the preset's value), and Reset puts the whole effect back. Switching an
 * effect off keeps its settings.
 */
export function PadFxPanel({ track, index, pad }: { track: Track; index: number; pad: DrumPad }) {
  const proj = projectStore.get().project!;
  const padNote = pad.pitched ? pad.rootNote : 60 + songTonic(proj); // tuned effects default to the drum's note, or the song key
  const hit = () => setTimeout(() => void getEngine().noteOn(track.id, index, 0.9), 30);
  /** edit the effect of this type (created on first use), keeping the list in chain order */
  const edit = (type: PadFxType, fn: (fx: PadFx) => PadFx, coalesce?: string) =>
    commit((d) => {
      const p = d.tracks.find((t) => t.id === track.id)?.drums?.pads[index] as DrumPad | undefined;
      if (!p) return;
      const list = ((p.fx ?? []) as PadFx[]).slice();
      const k = list.findIndex((f) => f.type === type);
      const cur = k >= 0 ? list[k] : { ...newFx(type, padNote), on: false };
      const next = fn(cur);
      if (k >= 0) list[k] = next; else list.push(next);
      list.sort((a, b) => FX_TYPES.indexOf(a.type) - FX_TYPES.indexOf(b.type));
      p.fx = list;
    }, coalesce ? { coalesce } : undefined);
  const onCount = (pad.fx ?? []).filter((f) => f.on !== false).length;
  return (
    <div className="col padfx" data-testid="pad-fx-panel">
      <span className="small faint">{onCount ? `${onCount} on` : 'All off'} · switch an effect on to hear it; they run top to bottom on every hit. ↺ puts a dial back to its default.</span>
      {FX_TYPES.map((type) => {
        const def = FX_DEFS[type];
        const fx = (pad.fx ?? []).find((f) => f.type === type);
        const on = !!fx && fx.on !== false;
        const edited = !!fx && isEdited(fx, padNote);
        const setParam = (key: string, v: number, coalesce?: string) => edit(type, (f) => ({ ...f, params: { ...f.params, [key]: v } }), coalesce);
        return (
          <div key={type} className={`fxslot ${on ? 'on' : 'off'}`} data-testid={`fx-${type}`}>
            <div className="row fxhead">
              <label className="row" title={on ? `Switch ${def.label} off (keeps its settings)` : `Switch ${def.label} on`}>
                <input type="checkbox" data-testid={`fx-on-${type}`} checked={on} onChange={(e) => { edit(type, (f) => ({ ...f, on: e.target.checked })); if (e.target.checked) hit(); }} />
                <b>{def.label}</b>
              </label>
              {on ? (
                <>
                  <select data-testid={`fx-preset-${type}`} value={basePreset(fx!).name} title="Preset: sets every dial (the dials' defaults)"
                    onChange={(e) => { edit(type, (f) => withPreset(f, e.target.value)); hit(); }}>
                    {def.presets.map((p) => <option key={p.name}>{p.name}</option>)}
                  </select>
                  {edited && <span className="small faint" data-testid={`fx-edited-${type}`}>edited</span>}
                  <button className="ghost" data-testid={`fx-reset-${type}`} disabled={!edited} title={`Every dial back to “${basePreset(fx!).name}”, intensity 100%`}
                    onClick={() => { edit(type, (f) => resetFx(f, padNote)); hit(); }}>Reset</button>
                </>
              ) : <span className="small faint">{def.desc}</span>}
            </div>
            {on && (
              <>
                <span className="small faint">{def.desc}</span>
                <Knob label="Intensity" min={0} max={1} step={0.01} value={intensity(fx!)} def={1} testid={`fx-${type}-amount`} fmt={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => edit(type, (f) => { const n: PadFx = { ...f, amount: v }; if (v >= 0.999) delete n.amount; return n; }, `fx-${pad.id}-${type}-amount`)} />
                {def.params.map((d) => {
                  const v = param(fx!, d.key), dv = defaultParam(fx!, d.key, padNote);
                  if (d.kind === 'choice' || d.kind === 'note') {
                    return (
                      <label key={d.key} className="row small fxchoice">{d.label}
                        <select data-testid={`fx-${type}-${d.key}`} value={Math.round(v)} onChange={(e) => { setParam(d.key, parseInt(e.target.value)); hit(); }}>
                          {d.kind === 'note'
                            ? Array.from({ length: d.max - d.min + 1 }, (_, k) => d.min + k).map((n) => <option key={n} value={n}>{noteName(n)}</option>)
                            : d.options!.map((o, k) => <option key={o} value={k}>{o}</option>)}
                        </select>
                        <ResetButton changed={Math.round(v) !== Math.round(dv)} what={d.kind === 'note' ? noteName(dv) : d.options![Math.round(dv)]} testid={`fx-${type}-${d.key}-reset`}
                          onReset={() => { setParam(d.key, dv); hit(); }} />
                        {d.kind === 'note' && <span className="faint mono">{fmtParam(d, v).split(' · ')[1]} · on 432</span>}
                      </label>
                    );
                  }
                  return <Knob key={d.key} label={d.label} min={d.min} max={d.max} step={d.step} value={v} def={dv} testid={`fx-${type}-${d.key}`} fmt={(x) => fmtParam(d, x)}
                    onChange={(nv) => setParam(d.key, nv, `fx-${pad.id}-${type}-${d.key}`)} />;
                })}
              </>
            )}
          </div>
        );
      })}
      <span className="small faint">Effects stay with this drum when you pick another sound, and are saved with it to Custom.</span>
    </div>
  );
}
