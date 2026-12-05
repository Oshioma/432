import React, { useRef, useState } from 'react';
import * as C from '../app/controller';
import { AUTOMATION_PARAMS, valueAt } from '../core/automation';
import { sortedSections } from '../core/arrange';
import { snap } from '../core/project';
import type { AutomationLane, AutomationParam, Project, Track } from '../core/types';
import { ui } from '../store/ui';

export const SECTION_H = 24;
export const AUTO_H = 58;

/** Named song sections above the tracks. Drag a block sideways to reorder; buttons duplicate, loop or delete. */
export function SectionStrip({ project, ppb, width, headerW }: { project: Project; ppb: number; width: number; headerW: number }) {
  const secs = sortedSections(project);
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null);
  const onDown = (e: React.MouseEvent, id: string) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const x0 = e.clientX;
    let dx = 0;
    const mm = (ev: MouseEvent) => { dx = ev.clientX - x0; setDrag({ id, dx }); };
    const mu = () => {
      window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu);
      setDrag(null);
      if (Math.abs(dx) < 8) { C.sectionAction(id, 'jump'); return; }
      const s = secs.find((x) => x.id === id)!;
      const centre = s.start + s.length / 2 + dx / ppb;
      const others = secs.filter((x) => x.id !== id);
      let idx = others.findIndex((x) => centre < x.start + x.length / 2);
      if (idx < 0) idx = others.length;
      const order = others.map((x) => x.id);
      order.splice(idx, 0, id);
      C.reorderSectionsTo(order);
    };
    window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
  };
  const rename = (id: string, name: string) => {
    const n = window.prompt('Section name', name);
    if (n && n.trim()) C.updateSection(id, { name: n.trim().slice(0, 40) });
  };
  return (
    <div className="sectionstrip" style={{ height: SECTION_H }} data-testid="section-strip">
      <div className="corner" style={{ width: headerW }}>
        <span className="small faint">Sections</span>
        <button className="ghost small" data-testid="add-section" title="Add a section from the loop region (or 8 bars at the playhead)" onClick={() => C.createSection()}>+ Section</button>
        <button className="ghost small" title="All sections" onClick={() => ui.set({ dialog: 'sections' })}>☰</button>
      </div>
      <div className="secscale" style={{ width }}>
        {secs.map((s) => (
          <div key={s.id} className={`secblock ${drag?.id === s.id ? 'dragging' : ''}`} data-testid={`section-${s.name}`}
            style={{ left: s.start * ppb + (drag?.id === s.id ? drag.dx : 0), width: Math.max(12, s.length * ppb - 2), background: s.color }}
            onMouseDown={(e) => onDown(e, s.id)} onDoubleClick={() => rename(s.id, s.name)} title="Click: jump · drag: reorder · double-click: rename">
            <span className="secname">{s.name}</span>
            <span className="secbtns">
              <button title="Loop this section" onClick={() => C.sectionAction(s.id, 'loop')}>⟲</button>
              <button title="Duplicate (inserts a copy after it)" data-testid="sec-dup" onClick={() => C.sectionAction(s.id, 'duplicate')}>⧉</button>
              <button title="Delete section and its contents" data-testid="sec-del" onClick={() => { if (window.confirm(`Delete “${s.name}” and everything in it?`)) C.sectionAction(s.id, 'delete'); }}>✕</button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const PARAMS = (Object.keys(AUTOMATION_PARAMS) as AutomationParam[]).filter((p) => p !== 'cutoff');

/** One automation lane under a track: click to add a point, drag to move, double-click a point to delete. */
export function AutomationRow({ t, lane, ppb, width, headerW, snapTo }: { t: Track; lane: AutomationLane; ppb: number; width: number; headerW: number; snapTo: number }) {
  const def = AUTOMATION_PARAMS[lane.param];
  const ref = useRef<SVGSVGElement>(null);
  const h = AUTO_H - 8;
  const yOf = (v: number) => 4 + (1 - (v - def.min) / (def.max - def.min)) * h;
  const vOf = (y: number) => def.min + (1 - (y - 4) / h) * (def.max - def.min);
  const pos = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    const b = Math.max(0, (e.clientX - r.left) / ppb);
    return { beat: snapTo > 0 ? snap(b, snapTo) : b, value: Math.min(def.max, Math.max(def.min, vOf(e.clientY - r.top))) };
  };
  const dragPoint = (index: number, e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    const key = `aut:${lane.id}:${Date.now()}`;
    let i = index;
    const mm = (ev: MouseEvent) => {
      const p = pos(ev);
      C.setAutomationPoints(t.id, lane.id, (pts) => {
        const cur = pts[i];
        if (!cur) return;
        cur.beat = p.beat; cur.value = p.value;
        pts.sort((a, b) => a.beat - b.beat);
        i = pts.indexOf(cur);
      }, key);
    };
    const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
    window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
  };
  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const p = pos(e);
    let idx = -1;
    C.setAutomationPoints(t.id, lane.id, (pts) => { pts.push(p); pts.sort((a, b) => a.beat - b.beat); idx = pts.findIndex((x) => x.beat === p.beat && x.value === p.value); });
    if (idx >= 0) dragPoint(idx, e);
  };
  const pts = lane.points;
  const staticV = def.of(t);
  const path = pts.length
    ? [`M0,${yOf(pts[0].value)}`, ...pts.map((x) => `L${x.beat * ppb},${yOf(x.value)}`), `L${width},${yOf(pts[pts.length - 1].value)}`].join(' ')
    : `M0,${yOf(staticV)} L${width},${yOf(staticV)}`;
  const fmt = (v: number) => (def.unit === 'dB' ? `${v.toFixed(1)} dB` : lane.param === 'pan' ? (Math.abs(v) < 0.01 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`) : `${Math.round(v * 100)}%`);
  return (
    <div className="autorow" style={{ height: AUTO_H }} data-testid={`auto-${t.name}-${lane.param}`}>
      <div className="autohead" style={{ width: headerW }}>
        <span className="color" style={{ background: t.color }} />
        <span className="small">{def.label}</span>
        <span className="mono small faint">{pts.length ? `${pts.length} pts` : `static ${fmt(staticV)}`}</span>
        <button className="ghost small" title="Remove all points" onClick={() => C.setAutomationPoints(t.id, lane.id, (p) => { p.length = 0; })}>Clear</button>
        <button className="ghost small" title="Remove lane" onClick={() => C.removeAutomationLane(t.id, lane.id)}>✕</button>
      </div>
      <svg ref={ref} className="autolane" width={width} height={AUTO_H} onMouseDown={onDown}>
        <path d={path} fill="none" stroke={t.color} strokeWidth={1.6} opacity={pts.length ? 1 : 0.35} strokeDasharray={pts.length ? undefined : '4 4'} />
        {pts.map((x, i) => (
          <circle key={i} cx={x.beat * ppb} cy={yOf(x.value)} r={4.5} fill="#fff" stroke={t.color} strokeWidth={2} data-testid="auto-point"
            onMouseDown={(e) => dragPoint(i, e)}
            onDoubleClick={(e) => { e.stopPropagation(); C.setAutomationPoints(t.id, lane.id, (p) => { p.splice(i, 1); }); }}>
            <title>{`beat ${x.beat.toFixed(2)} · ${fmt(x.value)} (double-click to delete)`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

/** Small control in the track header: show/hide lanes and add a lane for a parameter. */
export function AutomationToggle({ t, shown }: { t: Track; shown: boolean }) {
  const has = (t.automation ?? []).length > 0;
  return (
    <span className="row" style={{ gap: 2 }}>
      <button className={`tbtn ${shown && has ? 'on' : ''}`} title="Show automation lanes" data-testid={`auto-toggle-${t.name}`}
        onClick={() => ui.set({ showAutomation: { ...ui.get().showAutomation, [t.id]: !shown } })}>A</button>
      <select className="autoadd" value="" title="Add an automation lane" data-testid={`auto-add-${t.name}`}
        onChange={(e) => { if (e.target.value) C.addAutomationLane(t.id, e.target.value as AutomationParam); }}>
        <option value="">+</option>
        {PARAMS.map((p) => <option key={p} value={p}>{AUTOMATION_PARAMS[p].label}</option>)}
      </select>
    </span>
  );
}

export const visibleLanes = (t: Track, shown: boolean) => (shown ? (t.automation ?? []).filter((l) => l.visible !== false) : []);
export { valueAt };
