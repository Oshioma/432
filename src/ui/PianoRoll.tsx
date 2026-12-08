import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { commit, projectStore } from '../store/projectStore';
import * as C from '../app/controller';
import { secPerBeat } from '../core/project';
import { ui } from '../store/ui';
import { getEngine } from '../audio/engine';
import { isBlackKey, midiToFreq, noteName } from '../core/tuning';
import { uid } from '../core/ids';
import type { MidiClip, MidiNote, Track } from '../core/types';

const ROW = 14;
const KEYS_W = 54;

interface NDrag { mode: 'move' | 'resize'; ids: string[]; dBeat: number; dPitch: number; dLen: number; copy: boolean }

export function PianoRoll({ clip, track }: { clip: MidiClip; track: Track }) {
  const [ppb, setPpb] = useState(72);
  const [snapV, setSnapV] = useState(0.25);
  const [lastLen, setLastLen] = useState(0.5);
  const [qStrength, setQStrength] = useState(1);
  const bpm = useStore(projectStore, (x) => x.project?.bpm ?? 120);
  const [drag, setDrag] = useState<NDrag | null>(null);
  const selected = useStore(ui, (s) => s.selectedNoteIds);
  const playhead = useStore(ui, (s) => s.playhead);
  const gridRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<HTMLDivElement>(null);
  const velRef = useRef<HTMLDivElement>(null);
  const width = clip.length * ppb;
  const height = 128 * ROW;
  const snapB = (b: number) => (snapV > 0 ? Math.round(b / snapV) * snapV : b);
  const floorB = (b: number) => (snapV > 0 ? Math.floor(b / snapV) * snapV : b);
  const yOf = (pitch: number) => (127 - pitch) * ROW;

  useLayoutEffect(() => {
    const g = gridRef.current;
    if (!g) return;
    const ps = clip.notes.map((n) => n.pitch);
    const center = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 60;
    g.scrollTop = yOf(center) - g.clientHeight / 2;
    g.scrollLeft = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.id]);
  useEffect(() => () => ui.set({ selectedNoteIds: [] }), [clip.id]);

  const sync = () => {
    const g = gridRef.current!;
    if (keysRef.current) keysRef.current.scrollTop = g.scrollTop;
    if (velRef.current) (velRef.current.firstChild as HTMLElement).style.transform = `translateX(${-g.scrollLeft}px)`;
  };

  const update = (fn: (c: MidiClip) => void, coalesce?: string) =>
    commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c && c.type === 'midi') fn(c as MidiClip); }, { coalesce });

  const audition = (pitch: number, vel = 0.8) => {
    const e = getEngine();
    void e.noteOn(track.id, pitch, vel);
    setTimeout(() => e.noteOff(track.id, pitch), 260);
  };

  const pos = (e: { clientX: number; clientY: number }) => {
    const g = gridRef.current!;
    const r = g.getBoundingClientRect();
    return { beat: (e.clientX - r.left + g.scrollLeft) / ppb, pitch: 127 - Math.floor((e.clientY - r.top + g.scrollTop) / ROW) };
  };

  const beginDrag = (e: React.PointerEvent, ids: string[], mode: NDrag['mode'], coalesceKey?: string) => {
    const p0 = pos(e);
    const copy = e.altKey && mode === 'move';
    let cur: NDrag = { mode, ids, dBeat: 0, dPitch: 0, dLen: 0, copy };
    let moved = false;
    const notes0 = clip.notes.filter((n) => ids.includes(n.id));
    const anchor = notes0[0];
    const mm = (ev: MouseEvent) => {
      const p = pos(ev);
      moved = true;
      if (mode === 'move') {
        const nb = snapB(anchor.start + (p.beat - p0.beat));
        let dBeat = nb - anchor.start;
        const minStart = Math.min(...notes0.map((n) => n.start));
        if (minStart + dBeat < 0) dBeat = -minStart;
        const dPitch = Math.max(-Math.min(...notes0.map((n) => n.pitch)), Math.min(127 - Math.max(...notes0.map((n) => n.pitch)), p.pitch - p0.pitch));
        if (dPitch !== cur.dPitch && notes0.length === 1) audition(anchor.pitch + dPitch);
        cur = { ...cur, dBeat, dPitch };
      } else {
        const end = snapB(anchor.start + anchor.length + (p.beat - p0.beat));
        cur = { ...cur, dLen: Math.max(snapV || 1 / 32, end - anchor.start) - anchor.length };
      }
      setDrag(cur);
    };
    const mu = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', mu);
      window.removeEventListener('pointercancel', mu);
      setDrag(null);
      if (!moved) return;
      const minLen = snapV || 1 / 32;
      if (cur.copy) {
        const copies = notes0.map((n) => ({ ...n, id: uid('n'), start: n.start + cur.dBeat, pitch: n.pitch + cur.dPitch }));
        update((c) => { c.notes.push(...copies); });
        ui.set({ selectedNoteIds: copies.map((n) => n.id) });
        return;
      }
      update((c) => {
        for (const n of c.notes) if (cur.ids.includes(n.id)) {
          if (cur.mode === 'move') { n.start += cur.dBeat; n.pitch += cur.dPitch; }
          else { n.length = Math.max(minLen, n.length + cur.dLen); }
        }
      }, coalesceKey);
      if (cur.mode === 'resize' && notes0.length === 1) setLastLen(Math.max(minLen, anchor.length + cur.dLen));
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    window.addEventListener('pointercancel', mu);
  };

  const onGridDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    const p = pos(e);
    if (p.pitch < 0 || p.pitch > 127 || p.beat >= clip.length) return;
    const n: MidiNote = { id: uid('n'), pitch: p.pitch, start: Math.max(0, floorB(p.beat)), length: lastLen, velocity: Math.round(ui.get().typingVelocity * 127) };
    const key = `new-${n.id}`;
    update((c) => { c.notes.push(n); }, key);
    ui.set({ selectedNoteIds: [n.id] });
    audition(n.pitch, n.velocity / 127);
    // drag right to stretch the new note
    const x0 = e.clientX;
    const mm = (ev: MouseEvent) => {
      const dx = (ev.clientX - x0) / ppb;
      if (dx <= 0) return;
      const len = Math.max(snapV || 1 / 32, snapB(n.start + lastLen + dx) - n.start);
      update((c) => { const m = c.notes.find((x) => x.id === n.id); if (m) m.length = len; }, key);
    };
    const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', mu);
  };

  const onNoteDown = (e: React.PointerEvent, n: MidiNote, resize: boolean) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    let ids = selected;
    if (e.shiftKey) ids = ids.includes(n.id) ? ids.filter((i) => i !== n.id) : [...ids, n.id];
    else if (!ids.includes(n.id)) ids = [n.id];
    ui.set({ selectedNoteIds: ids });
    if (!resize) audition(n.pitch, n.velocity / 127);
    if (ids.includes(n.id)) beginDrag(e, resize ? [n.id, ...ids.filter((i) => i !== n.id)] : [n.id, ...ids.filter((i) => i !== n.id)], resize ? 'resize' : 'move');
  };

  const deleteNote = (id: string) => { update((c) => { c.notes = c.notes.filter((x) => x.id !== id); }); ui.set({ selectedNoteIds: selected.filter((x) => x !== id) }); };

  const shown = clip.notes.map((n) => {
    if (!drag || !drag.ids.includes(n.id) || drag.copy) return n;
    return drag.mode === 'move' ? { ...n, start: n.start + drag.dBeat, pitch: n.pitch + drag.dPitch } : { ...n, length: Math.max(snapV || 1 / 32, n.length + drag.dLen) };
  });

  const onVelDown = (e: React.PointerEvent) => {
    const lane = velRef.current!;
    const r = lane.getBoundingClientRect();
    const g = gridRef.current!;
    const beat = (e.clientX - r.left + g.scrollLeft) / ppb;
    const cands = clip.notes.filter((n) => Math.abs(n.start - beat) * ppb < 8);
    if (!cands.length) return;
    const target = cands.find((n) => selected.includes(n.id)) ?? cands[0];
    const ids = selected.includes(target.id) ? selected : [target.id];
    const set = (ev: { clientY: number }) => {
      const v = Math.max(1, Math.min(127, Math.round((1 - (ev.clientY - r.top) / r.height) * 127)));
      update((c) => { for (const n of c.notes) if (ids.includes(n.id)) n.velocity = v; }, `vel-${clip.id}`);
    };
    set(e);
    const mm = (ev: MouseEvent) => set(ev);
    const mu = () => { window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', mu); };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
  };

  const selNotes = clip.notes.filter((n) => selected.includes(n.id));
  const rows = [];
  for (let p = 127; p >= 0; p--) {
    rows.push(
      <div key={p} className={`key ${isBlackKey(p) ? 'black' : ''} ${p % 12 === 0 ? 'c' : ''}`} style={{ top: yOf(p), height: ROW }}
        title={`${noteName(p)} · ${midiToFreq(p).toFixed(2)} Hz`} onMouseDown={() => audition(p)}>
        {p % 12 === 0 ? noteName(p) : ''}
      </div>,
    );
  }
  // grid lines: bars, beats, and the chosen note grid (1/8, 1/16, 1/32) when it's finer than a beat and wide enough to see
  const sub = snapV > 0 && snapV < 1 && ppb * snapV >= 4 ? ppb * snapV : 0;
  const rowBg = {
    width, height,
    backgroundImage: [
      `repeating-linear-gradient(90deg, rgba(255,255,255,.13) 0 1px, transparent 1px ${ppb * 4}px)`,
      `repeating-linear-gradient(90deg, rgba(255,255,255,.07) 0 1px, transparent 1px ${ppb}px)`,
      ...(sub ? [`repeating-linear-gradient(90deg, rgba(255,255,255,.028) 0 1px, transparent 1px ${sub}px)`] : []),
      `repeating-linear-gradient(180deg, transparent 0 ${ROW - 1}px, rgba(255,255,255,.04) ${ROW - 1}px ${ROW}px)`,
    ].join(','),
    backgroundColor: '#14171e',
  };

  return (
    <div className="col" style={{ flex: 1, minWidth: 0, gap: 0 }}>
      <div className="row small" style={{ padding: '5px 10px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <b>Piano roll</b><span className="faint">· {clip.name} · {clip.notes.length} notes · notes sound at A4 = 432 Hz</span>
        <div className="grow" />
        <select value={snapV} onChange={(e) => setSnapV(parseFloat(e.target.value))} title="Note grid: where notes snap, and the lines drawn" data-testid="proll-grid">
          <option value={1}>Grid 1/4</option><option value={0.5}>Grid 1/8</option><option value={0.25}>Grid 1/16</option><option value={0.125}>Grid 1/32</option><option value={0}>Grid off</option>
        </select>
        <button className="ghost" onClick={() => setPpb(Math.max(20, ppb / 1.3))}>−</button>
        <button className="ghost" onClick={() => setPpb(Math.min(320, ppb * 1.3))}>+</button>
        <label className="row">Velocity
          <input type="number" min={1} max={127} disabled={!selNotes.length} value={selNotes.length ? selNotes[0].velocity : ''} data-testid="note-velocity"
            onChange={(e) => { const v = Math.max(1, Math.min(127, parseInt(e.target.value) || 1)); update((c) => { for (const n of c.notes) if (selected.includes(n.id)) n.velocity = v; }, `velnum-${clip.id}`); }} />
        </label>
        <select value={qStrength} onChange={(e) => setQStrength(parseFloat(e.target.value))} title="Quantize strength" data-testid="q-strength">
          <option value={1}>Q 100%</option><option value={0.75}>Q 75%</option><option value={0.5}>Q 50%</option><option value={0.25}>Q 25%</option>
        </select>
        <button disabled={!snapV || !clip.notes.length} data-testid="quantize" title="Quantize selected notes (all notes if none selected) to the grid"
          onClick={() => C.quantizeNotes(clip.id, snapV, qStrength, selected)}>Quantize</button>
        <button className="ghost" disabled={!selNotes.length} title="Nudge earlier by 5 ms" data-testid="nudge-l" onClick={() => C.nudgeNotes(clip.id, selected, -0.005 / secPerBeat(bpm))}>◂</button>
        <button className="ghost" disabled={!selNotes.length} title="Nudge later by 5 ms" data-testid="nudge-r" onClick={() => C.nudgeNotes(clip.id, selected, 0.005 / secPerBeat(bpm))}>▸</button>
        <button className="ghost" disabled={!clip.notes.length} title="Humanize: ±8 ms timing, ±8 velocity (selected, or all)" onClick={() => C.humanizeNotes(clip.id, selected, 8, 8)}>Humanize</button>
        <label className="row" title="Swing delays off-beat 16ths (100% = triplet feel)">Swing
          <input type="range" min={0} max={1} step={0.05} value={clip.swing ?? 0} data-testid="swing" onChange={(e) => C.setClipSwing(clip.id, parseFloat(e.target.value))} />
          <span className="mono">{Math.round((clip.swing ?? 0) * 100)}%</span>
        </label>
        <button disabled={!selNotes.length} onClick={() => { update((c) => { c.notes = c.notes.filter((n) => !selected.includes(n.id)); }); ui.set({ selectedNoteIds: [] }); }}>Delete notes</button>
        <label className="row">Length (bars)
          <input type="number" min={1} max={256} value={Math.round(clip.length / 4 * 100) / 100}
            onChange={(e) => { const v = parseFloat(e.target.value); if (v > 0) update((c) => { c.length = v * 4; }, `len-${clip.id}`); }} />
        </label>
      </div>
      <div className="proll" style={{ flex: 1, minHeight: 0 }}>
        <div className="keys" ref={keysRef}><div style={{ position: 'relative', height }}>{rows}</div></div>
        <div className="grid" ref={gridRef} onScroll={sync} data-testid="piano-grid">
          <div style={{ position: 'relative', ...rowBg }} onMouseDown={onGridDown} data-grid-step={sub || undefined}>
            {shown.map((n) => (
              <div key={n.id} className={`note ${selected.includes(n.id) ? 'sel' : ''}`}
                style={{ left: n.start * ppb, top: yOf(n.pitch) + 1, width: Math.max(4, n.length * ppb - 1), height: ROW - 2, background: track.color, opacity: n.start >= clip.length ? 0.35 : 0.45 + 0.55 * (n.velocity / 127) }}
                title={`${noteName(n.pitch)} · vel ${n.velocity} · ${midiToFreq(n.pitch).toFixed(2)} Hz`}
                onPointerDown={(e) => onNoteDown(e, n, false)}
                onDoubleClick={(e) => { e.stopPropagation(); deleteNote(n.id); }}
                onContextMenu={(e) => { e.preventDefault(); deleteNote(n.id); }}>
                <div className="rh" onPointerDown={(e) => onNoteDown(e, n, true)} />
              </div>
            ))}
            {playhead >= clip.start && playhead <= clip.start + clip.length && <div className="playhead" style={{ left: (playhead - clip.start) * ppb }} />}
          </div>
        </div>
        <div className="vlabel">Velocity</div>
        <div className="vel" ref={velRef} onPointerDown={onVelDown} title="Drag a bar to set velocity">
          <div style={{ position: 'relative', width, height: '100%' }}>
            {shown.map((n) => (
              <div key={n.id} className="velbar" style={{ left: n.start * ppb, height: `${(n.velocity / 127) * 92}%`, background: selected.includes(n.id) ? '#fff' : track.color }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
