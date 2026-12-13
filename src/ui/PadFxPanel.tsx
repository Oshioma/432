import React from 'react';
import { useStore } from '../lib/createStore';
import { commit, projectStore } from '../store/projectStore';
import { ui } from '../store/ui';
import { getEngine } from '../audio/engine';
import { FX_CATEGORIES, FX_DEFS, FX_TYPES, basePreset, defaultParam, fmtParam, intensity, isEdited, newFx, param, resetFx, withPreset } from '../core/padFx';
import { songTonic } from '../core/drumPitch';
import { noteName } from '../core/tuning';
import type { DrumPad, PadFx, PadFxType, Track } from '../core/types';
import { Knob, ResetButton } from './common';

type Edit = (type: PadFxType, fn: (fx: PadFx) => PadFx, coalesce?: string) => void;

/** Apply `fn` to the effect of this type in `list` (created, switched off, on first use); the list stays in chain order. */
function editList(list: PadFx[] | undefined, type: PadFxType, padNote: number, fn: (fx: PadFx) => PadFx): PadFx[] {
  const out = (list ?? []).slice();
  const k = out.findIndex((f) => f.type === type);
  const next = fn(k >= 0 ? out[k] : { ...newFx(type, padNote), on: false });
  if (k >= 0) out[k] = next; else out.push(next);
  return out.sort((a, b) => FX_TYPES.indexOf(a.type) - FX_TYPES.indexOf(b.type));
}

/** Drums page › FX: the chosen drum's effects, on every hit. */
export function PadFxPanel({ track, index, pad }: { track: Track; index: number; pad: DrumPad }) {
  const proj = projectStore.get().project!;
  const padNote = pad.pitched ? pad.rootNote : 60 + songTonic(proj); // tuned effects default to the drum's note, or the song key
  const edit: Edit = (type, fn, coalesce) => commit((d) => {
    const p = d.tracks.find((t) => t.id === track.id)?.drums?.pads[index] as DrumPad | undefined;
    if (p) p.fx = editList(p.fx as PadFx[] | undefined, type, padNote, fn);
  }, coalesce ? { coalesce } : undefined);
  return <FxChain list={pad.fx} padNote={padNote} edit={edit} id={`${track.id}-${pad.id}`} what="hit"
    hit={() => setTimeout(() => void getEngine().noteOn(track.id, index, 0.9), 30)}
    foot="Effects stay with this drum when you pick another sound, and are saved with it to Custom." />;
}

/** Instrument › FX: the track's effects, on every note (or audio clip) it plays. */
export function TrackFxPanel({ t }: { t: Track }) {
  const proj = projectStore.get().project!;
  const padNote = 60 + songTonic(proj);
  const edit: Edit = (type, fn, coalesce) => commit((d) => {
    const x = d.tracks.find((y) => y.id === t.id);
    if (x) x.soundFx = editList(x.soundFx as PadFx[] | undefined, type, padNote, fn);
  }, coalesce ? { coalesce } : undefined);
  const audio = t.kind === 'audio';
  const hit = audio ? null : () => setTimeout(() => { const e = getEngine(); void e.noteOn(t.id, 69, 0.8); setTimeout(() => e.noteOff(t.id, 69), 700); }, 30);
  return <FxChain list={t.soundFx} padNote={padNote} edit={edit} id={t.id} what={audio ? 'clip' : 'note'} hit={hit}
    foot={audio ? 'On an audio track every clip goes through these effects; Reverse plays each clip backwards. Press play to hear them.'
      : 'Every note goes through these effects (Swell, Vibrato, Pitch Drop… start with each note). Reverse plays each note’s first Length backwards, swelling into it.'} />;
}

function FxChain({ list, padNote, edit, hit, id, what, foot }: {
  list: PadFx[] | undefined; padNote: number; edit: Edit; hit: (() => void) | null; id: string; what: string; foot: string;
}) {
  const tab = useStore(ui, (u) => u.fxTab);
  const play = () => hit?.();
  const isOn = (type: PadFxType) => { const f = (list ?? []).find((x) => x.type === type); return !!f && f.on !== false; };
  const onCount = FX_TYPES.filter(isOn).length;
  const groups = FX_CATEGORIES.filter((c) => tab === 'all' || c.key === tab)
    .map((c) => ({ ...c, types: FX_TYPES.filter((t) => FX_DEFS[t].cat === c.key) }));
  const count = (cat: string) => FX_TYPES.filter((t) => FX_DEFS[t].cat === cat && isOn(t)).length;
  return (
    <div className="col padfx" data-testid="pad-fx-panel">
      <div className="fxtabs" role="tablist">
        <button className={tab === 'all' ? 'on' : ''} data-testid="fxtab-all" onClick={() => ui.set({ fxTab: 'all' })}>All{onCount ? ` · ${onCount} on` : ''}</button>
        {FX_CATEGORIES.map((c) => (
          <button key={c.key} className={tab === c.key ? 'on' : ''} data-testid={`fxtab-${c.key}`} onClick={() => ui.set({ fxTab: c.key })}>
            {c.label}{count(c.key) ? ` · ${count(c.key)}` : ''}
          </button>
        ))}
      </div>
      <span className="small faint">
        <span className="fxtag drum">🥁 drum</span> made for hits · <span className="fxtag notes">♪ notes</span> made for notes and held sounds — every effect works on anything.
        {' '}Switch one on to hear it on every {what}; the ones on always run Shape → Grit → Pitch → Movement → Reverb & Echo. ↺ puts a dial back to its default.
      </span>
      <div className="fxlist">
        {groups.map((g) => (
          <div key={g.key} className="fxgroup" data-testid={`fxgroup-${g.key}`}>
            {tab === 'all' && <div className="fxgrouphead">{g.label}{count(g.key) ? <span className="faint"> · {count(g.key)} on</span> : ''}</div>}
        {g.types.map((type) => {
          const def = FX_DEFS[type];
          const fx = (list ?? []).find((f) => f.type === type);
          const on = !!fx && fx.on !== false;
          const edited = !!fx && isEdited(fx, padNote);
          const setParam = (key: string, v: number, coalesce?: string) => edit(type, (f) => ({ ...f, params: { ...f.params, [key]: v } }), coalesce);
          return (
            <div key={type} className={`fxslot ${on ? 'on' : 'off'}`} data-testid={`fx-${type}`}>
              <div className="row fxhead">
                <label className="row" title={on ? `Switch ${def.label} off (keeps its settings)` : `Switch ${def.label} on`}>
                  <input type="checkbox" data-testid={`fx-on-${type}`} checked={on} onChange={(e) => { edit(type, (f) => ({ ...f, on: e.target.checked })); if (e.target.checked) play(); }} />
                  <b>{def.label}</b>
                </label>
                <span className={`fxtag ${def.drum ? 'drum' : 'notes'}`} data-testid={`fx-tag-${type}`} title={def.drum ? 'From the drum effects: made for hits, works on anything' : 'Made for notes and held sounds, works on drums too'}>
                  {def.drum ? '🥁 drum' : '♪ notes'}
                </span>
                {!on && <span className="small faint fxdesc">{def.desc}</span>}
                {on && (
                  <>
                    <select data-testid={`fx-preset-${type}`} value={basePreset(fx!).name} title="Preset: sets every dial (the dials' defaults)"
                      onChange={(e) => { edit(type, (f) => withPreset(f, e.target.value)); play(); }}>
                      {def.presets.map((p) => <option key={p.name}>{p.name}</option>)}
                    </select>
                    {edited && <span className="small faint" data-testid={`fx-edited-${type}`}>edited</span>}
                    <button className="ghost" data-testid={`fx-reset-${type}`} disabled={!edited} title={`Every dial back to “${basePreset(fx!).name}”, intensity 100%`}
                      onClick={() => { edit(type, (f) => resetFx(f, padNote)); play(); }}>Reset</button>
                  </>
                )}
              </div>
              {on && <span className="small faint">{def.desc}</span>}
              {on && (
                <>
                  <Knob label="Intensity" min={0} max={1} step={0.01} value={intensity(fx!)} def={1} testid={`fx-${type}-amount`} fmt={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => edit(type, (f) => { const n: PadFx = { ...f, amount: v }; if (v >= 0.999) delete n.amount; return n; }, `fx-${id}-${type}-amount`)} />
                  {def.params.map((d) => {
                    const v = param(fx!, d.key), dv = defaultParam(fx!, d.key, padNote);
                    if (d.kind === 'choice' || d.kind === 'note') {
                      return (
                        <label key={d.key} className="row small fxchoice">{d.label}
                          <select data-testid={`fx-${type}-${d.key}`} value={Math.round(v)} onChange={(e) => { setParam(d.key, parseInt(e.target.value)); play(); }}>
                            {d.kind === 'note'
                              ? Array.from({ length: d.max - d.min + 1 }, (_, k) => d.min + k).map((n) => <option key={n} value={n}>{noteName(n)}</option>)
                              : d.options!.map((o, k) => <option key={o} value={k}>{o}</option>)}
                          </select>
                          <ResetButton changed={Math.round(v) !== Math.round(dv)} what={d.kind === 'note' ? noteName(dv) : d.options![Math.round(dv)]} testid={`fx-${type}-${d.key}-reset`}
                            onReset={() => { setParam(d.key, dv); play(); }} />
                          {d.kind === 'note' && <span className="faint mono">{fmtParam(d, v).split(' · ')[1]} · on 432</span>}
                        </label>
                      );
                    }
                    return <Knob key={d.key} label={d.label} min={d.min} max={d.max} step={d.step} value={v} def={dv} testid={`fx-${type}-${d.key}`} fmt={(x) => fmtParam(d, x)}
                      onChange={(nv) => setParam(d.key, nv, `fx-${id}-${type}-${d.key}`)} />;
                  })}
                </>
              )}
            </div>
          );
        })}
          </div>
        ))}
      </div>
      <span className="small faint">{foot}</span>
    </div>
  );
}
