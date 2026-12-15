import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { commit, projectStore } from '../store/projectStore';
import { ui, setFollow, type FollowMode } from '../store/ui';
import * as C from '../app/controller';
import { clipStretch } from '../core/audioSpec';
import { clipAcceptsTrack, projectEndBeat, secPerBeat, snap, trimClipEnd, trimClipStart, duplicateClip } from '../core/project';
import type { Clip, Project, Track } from '../core/types';
import { decodedNow, getPeaks, onAssetsChanged } from '../audio/assets';
import { levelGain } from '../audio/recorder';
import { idb } from '../store/db';
import { useIsPhone, useMedia } from '../lib/useMedia';
import { AUTO_H, AutomationRow, AutomationToggle, SECTION_H, SectionStrip, visibleLanes } from './ArrangeExtras';
import { Menu } from './common';
import { clipTuning, TUNING_LOOK } from './tuningLook';

const TRACK_H = 66;
const HEADER_W = 268;
/** Track header width: narrower on phones (names and M / S only; volume and pan are on the Mixer tab). */
function useHeaderW() {
  const phone = useIsPhone();
  const narrow = useMedia('(max-width: 560px)');
  return phone ? (narrow ? 124 : 176) : HEADER_W;
}
const RULER_H = 34;

function useAssetsTick() {
  const [, set] = useState(0);
  useEffect(() => onAssetsChanged(() => set((n) => n + 1)), []);
}

function TrackHeader({ t, selected, clipCount, autoShown, onReorderDown, lifted, onMenu }: { t: Track; selected: boolean; clipCount: number; autoShown: boolean; onReorderDown: (e: React.PointerEvent, grip: boolean) => void; lifted: boolean; onMenu: (x: number, y: number, rename: () => void) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(t.name);
  useEffect(() => setName(t.name), [t.name]);
  const upd = (fn: (x: Track) => void, coalesce?: string) => commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x) fn(x as Track); }, { coalesce });
  const kindLabel = { synth: t.synth?.preset ?? 'Synth', sampler: 'Sampler', drums: 'Drums · 16-step', audio: 'Audio' }[t.kind];
  return (
    <div className={`trackhead ${selected ? 'sel' : ''} ${lifted ? 'lifted' : ''}`} style={{ '--tc': t.color } as React.CSSProperties} aria-selected={selected} onMouseDown={() => ui.set({ selectedTrackId: t.id })} data-testid={`track-${t.name}`}
      onContextMenu={(e) => { e.preventDefault(); ui.set({ selectedTrackId: t.id }); onMenu(e.clientX, e.clientY, () => setEditing(true)); }}
      onPointerDown={(e) => onReorderDown(e, false)}>
      <div className="color" style={{ background: t.color }} />
      <div className="grip" data-testid={`track-grip-${t.name}`} title="Drag to move this track up or down" onPointerDown={(e) => { e.stopPropagation(); onReorderDown(e, true); }}>⋮⋮</div>
      <div className="body">
        <div className="row" style={{ gap: 4 }}>
          <div className="name" onDoubleClick={() => setEditing(true)} title="Double-click to rename">
            {editing ? (
              <input autoFocus type="text" value={name} onChange={(e) => setName(e.target.value)}
                onBlur={() => { setEditing(false); if (name.trim()) upd((x) => { x.name = name.trim().slice(0, 60); }); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setName(t.name); setEditing(false); } e.stopPropagation(); }} />
            ) : t.name}
          </div>
          <button className={`tbtn m ${t.mute ? 'on' : ''}`} title="Mute" onClick={() => upd((x) => { x.mute = !x.mute; })}>M</button>
          <button className={`tbtn s ${t.solo ? 'on' : ''}`} title="Solo" onClick={() => upd((x) => { x.solo = !x.solo; })}>S</button>
          <button className={`tbtn r ${t.armed ? 'on' : ''}`} title={t.kind === 'audio' ? 'Arm for microphone recording' : 'Arm for MIDI / keyboard recording'} onClick={() => upd((x) => { x.armed = !x.armed; })} data-testid={`arm-${t.name}`}>●</button>
          <button className="tbtn ghost" title="Track menu: rename, automation, delete (or right-click the track)" data-testid={`track-menu-${t.name}`}
            onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onMenu(r.left, r.bottom, () => setEditing(true)); }}>⋯</button>
        </div>
        <div className="row" style={{ gap: 4 }}><div className="kind grow">{kindLabel}</div><AutomationToggle t={t} shown={autoShown} /></div>
        <div className="sliders">
          <span>Vol</span>
          <input type="range" min={0} max={1.5} step={0.01} value={t.volume} onChange={(e) => upd((x) => { x.volume = parseFloat(e.target.value); }, `vol-${t.id}`)} onDoubleClick={() => upd((x) => { x.volume = 0.8; })} title={`${(20 * Math.log10(Math.max(1e-4, t.volume))).toFixed(1)} dB`} />
          <span>Pan</span>
          <input type="range" min={-1} max={1} step={0.01} value={t.pan} onChange={(e) => upd((x) => { x.pan = parseFloat(e.target.value); }, `pan-${t.id}`)} onDoubleClick={() => upd((x) => { x.pan = 0; })} title={t.pan === 0 ? 'C' : t.pan < 0 ? `L${Math.round(-t.pan * 100)}` : `R${Math.round(t.pan * 100)}`} />
        </div>
      </div>
    </div>
  );
}

/** The take being recorded on this track, growing as the song plays, with each note drawn the moment it's played. */
function LiveTakeView({ trackId, ppb, name }: { trackId: string; ppb: number; name: string }) {
  const take = useStore(C.liveRec, (x) => x.takes.find((k) => k.trackId === trackId) ?? null);
  const ref = useRef<HTMLCanvasElement>(null);
  const width = take ? Math.max(4, (take.end - take.start) * ppb) : 0;
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !take) return;
    const h = TRACK_H - 6 - 15, dpr = window.devicePixelRatio || 1, w = Math.max(1, Math.min(8000, Math.round(width)));
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d')!;
    g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.92)';
    if (take.wave) {
      // audio: a column per pixel, as tall as the loudest moment in it, mirrored about the middle
      const { beats, peaks } = take.wave, mid = h / 2, cols = new Float32Array(w);
      // with auto-level on, draw it as loud as it will be saved (the loudest moment so far near the top)
      let mx = 0; for (const v of peaks) if (v > mx) mx = v;
      const boost = take.wave.level ? levelGain(mx) : 1;
      for (let i = 0; i < beats.length; i++) {
        const x = Math.floor((beats[i] - take.start) * ppb);
        if (x >= 0 && x < w && peaks[i] > cols[x]) cols[x] = peaks[i];
      }
      for (let x = 0; x < w; x++) {
        if (!cols[x]) continue;
        const a = Math.max(0.5, Math.min(1, cols[x] * boost) * (mid - 2));
        g.fillRect(x, mid - a, 1, a * 2);
      }
      g.fillRect(0, mid, w, 1);
    } else if (take.drums) {
      const rows = Math.max(1, take.rows), rh = (h - 4) / rows;
      for (const n of take.notes) g.fillRect((n.start - take.start) * ppb, 2 + n.pitch * rh, Math.max(3, 0.25 * ppb - 2), Math.max(2, rh - 1));
    } else if (take.notes.length) {
      const lo = Math.min(...take.notes.map((n) => n.pitch)), hi = Math.max(...take.notes.map((n) => n.pitch));
      const range = Math.max(12, hi - lo + 1), nh = Math.max(2, Math.min(5, h / range));
      for (const n of take.notes) {
        const y = h - 3 - ((n.pitch - lo + (range - (hi - lo + 1)) / 2) / range) * (h - 6) - nh;
        g.fillRect((n.start - take.start) * ppb, y, Math.max(3, n.length * ppb - 1), nh);
      }
    }
  }, [take, width, ppb]);
  if (!take) return null;
  return (
    <div className="clip livetake" data-testid={`live-take-${name}`} data-notes={take.notes.length} data-points={take.wave?.peaks.length ?? 0} style={{ left: take.start * ppb, width }}>
      <div className="label"><span className="clip-name">● Recording…{take.notes.length ? ` ${take.notes.length} note${take.notes.length === 1 ? '' : 's'}` : ''}</span></div>
      <canvas ref={ref} style={{ width, height: TRACK_H - 6 - 15 }} />
    </div>
  );
}

function ClipCanvas({ clip, track, width, bpm }: { clip: Clip; track: Track; width: number; bpm: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useAssetsTick();
  const buf = clip.type === 'audio' ? decodedNow(clip.assetId) : null;
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const h = TRACK_H - 6 - 15;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.min(8000, Math.round(width)));
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d')!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.6)';
    const ppb = width / clip.length;
    if (clip.type === 'midi') {
      if (!clip.notes.length) return;
      const lo = Math.min(...clip.notes.map((n) => n.pitch)), hi = Math.max(...clip.notes.map((n) => n.pitch));
      const range = Math.max(12, hi - lo + 1);
      const nh = Math.max(2, Math.min(5, h / range));
      for (const n of clip.notes) {
        if (n.start >= clip.length) continue;
        const y = h - 3 - ((n.pitch - lo + (range - (hi - lo + 1)) / 2) / range) * (h - 6) - nh;
        g.fillRect(n.start * ppb, y, Math.max(2, Math.min(n.length, clip.length - n.start) * ppb - 1), nh);
      }
    } else if (clip.type === 'drums') {
      const rows = clip.steps.length;
      const rh = (h - 4) / rows;
      const steps = Math.ceil(clip.length / 0.25);
      for (let k = 0; k < steps; k++) {
        const st = ((Math.round(clip.patternOffset / 0.25) + k) % 16 + 16) % 16;
        clip.steps.forEach((row, r) => { if (row[st] > 0) g.fillRect(k * 0.25 * ppb + 1, 2 + r * rh, Math.max(2, 0.25 * ppb - 2), Math.max(1.5, rh - 1)); });
      }
    } else if (buf) {
      const pk = getPeaks(buf, clip.assetId, 256);
      const secPerPx = (clip.length * secPerBeat(bpm)) / width / clipStretch(clip, bpm);
      const mid = h / 2;
      g.beginPath();
      for (let x = 0; x < w; x++) {
        const t0 = clip.offset + x * secPerPx, t1 = t0 + secPerPx;
        const i0 = Math.floor((t0 * buf.sampleRate) / pk.per), i1 = Math.max(i0 + 1, Math.ceil((t1 * buf.sampleRate) / pk.per));
        if (i0 >= pk.min.length) break;
        let lo = 0, hi = 0;
        for (let i = i0; i < Math.min(i1, pk.min.length); i++) { lo = Math.min(lo, pk.min[i]); hi = Math.max(hi, pk.max[i]); }
        const gain = Math.pow(10, clip.gainDb / 20);
        g.rect(x, mid - hi * gain * mid, 1, Math.max(1, (hi - lo) * gain * mid));
      }
      g.fill();
      // fades
      g.strokeStyle = 'rgba(0,0,0,.7)';
      const fi = (clip.fadeIn / secPerBeat(bpm)) * ppb, fo = (clip.fadeOut / secPerBeat(bpm)) * ppb;
      g.beginPath(); g.moveTo(0, h); g.lineTo(fi, 0); g.moveTo(w - fo, 0); g.lineTo(w, h); g.stroke();
    }
  }, [clip, width, bpm, buf, track.color]);
  return <canvas ref={ref} />;
}

interface Drag { mode: 'move' | 'l' | 'r'; ids: string[]; dBeat: number; dTrack: number; copy: boolean; trimTo?: number }

export function Arrangement() {
  const project = useStore(projectStore, (s) => s.project);
  const sel = useStore(ui, (s) => ({ ids: s.selectedClipIds, track: s.selectedTrackId, ppb: s.pxPerBeat, snap: s.snap, auto: s.showAutomation }));
  const headerW = useHeaderW();
  const snapWord = ''; // the corner is full: the menu's tooltip says it's the grid snap
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dropTrack, setDropTrack] = useState<string | 'new' | null>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [reorder, setReorder] = useState<{ id: string; to: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [assetDur, setAssetDur] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!project) return;
    const ids = [...new Set(project.clips.filter((c) => c.type === 'audio').map((c) => (c as any).assetId as string))].filter((id) => !(id in assetDur));
    if (ids.length) void Promise.all(ids.map(async (id) => [id, (await idb.assetMeta(id))?.duration ?? 0] as const)).then((r) => setAssetDur((s) => ({ ...s, ...Object.fromEntries(r) })));
  }, [project, assetDur]);

  const totalBeats = useMemo(() => {
    if (!project) return 64;
    const bar = project.beatsPerBar;
    return Math.ceil(Math.max(projectEndBeat(project) + bar * 8, 64, project.loop.end + bar * 2) / bar) * bar;
  }, [project]);
  // ---- zoom: Ctrl/Cmd + wheel or a trackpad pinch zooms around the pointer; the − / + buttons around the middle;
  // Shift+Z or Fit zooms to the selected clips (or the whole song). The beat under the pointer stays put.
  const anchor = useRef<{ beat: number; px: number } | null>(null);
  const nav = useRef({ project, headerW, ids: sel.ids, tops: [] as number[] });
  nav.current.project = project; nav.current.headerW = headerW; nav.current.ids = sel.ids;
  const clampZ = (z: number) => Math.max(6, Math.min(200, z));
  const zoomTo = (next: number, aroundClientX?: number) => {
    const el = scrollRef.current, cur = ui.get().pxPerBeat, hw = nav.current.headerW;
    next = clampZ(next);
    if (el) {
      const r = el.getBoundingClientRect();
      const px = aroundClientX != null ? Math.max(0, aroundClientX - r.left - hw) : (el.clientWidth - hw) / 2;
      const beat = anchor.current ? anchor.current.beat + (px - anchor.current.px) / cur : (el.scrollLeft + px) / cur;
      anchor.current = { beat, px };
    }
    if (next !== cur) ui.set({ pxPerBeat: next }); else anchor.current = null;
  };
  useLayoutEffect(() => {
    const el = scrollRef.current, a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = Math.max(0, a.beat * sel.ppb - a.px);
  }, [sel.ppb]);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return; // plain wheel / two-finger swipe still scrolls
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      zoomTo(ui.get().pxPerBeat * Math.exp(-dy * 0.0025), e.clientX);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!project]);
  useEffect(() => {
    const fit = () => {
      const { project: p, ids, headerW: hw, tops: tp } = nav.current, el = scrollRef.current;
      if (!p || !el) return;
      const picked = p.clips.filter((c) => ids.includes(c.id));
      const b0 = picked.length ? Math.min(...picked.map((c) => c.start)) : 0;
      const b1 = picked.length ? Math.max(...picked.map((c) => c.start + c.length)) : Math.max(projectEndBeat(p), p.beatsPerBar * 4);
      const next = clampZ((el.clientWidth - hw - 32) / Math.max(1, b1 - b0));
      anchor.current = { beat: b0, px: 16 };
      if (next !== ui.get().pxPerBeat) ui.set({ pxPerBeat: next });
      else { el.scrollLeft = Math.max(0, b0 * next - 16); anchor.current = null; }
      // and bring the selected clips' tracks into view
      if (picked.length) {
        const rows = picked.map((c) => p.tracks.findIndex((t) => t.id === c.trackId)).filter((i) => i >= 0);
        const y0 = tp[Math.min(...rows)], y1 = tp[Math.max(...rows) + 1];
        if (y0 != null && y1 != null && (y0 < el.scrollTop + RULER_H + SECTION_H || y1 > el.scrollTop + el.clientHeight)) el.scrollTop = Math.max(0, y0 - RULER_H - SECTION_H - 8);
      } else el.scrollTop = 0;
    };
    window.addEventListener('432:zoom-fit', fit);
    return () => window.removeEventListener('432:zoom-fit', fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const follow = useStore(ui, (s) => s.follow);

  if (!project) return <div className="arrange" />;
  const ppb = sel.ppb;
  const width = totalBeats * ppb;
  const bar = project.beatsPerBar;
  const snapB = (b: number) => (sel.snap > 0 ? snap(b, sel.snap) : b);

  const beatFromClientX = (clientX: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    return (clientX - r.left + el.scrollLeft - headerW) / ppb;
  };
  // track rows can be followed by automation lanes, so rows have varying heights
  const tops: number[] = [];
  { let y = RULER_H + SECTION_H; for (const t of project.tracks) { tops.push(y); y += TRACK_H + visibleLanes(t, !!sel.auto[t.id]).length * AUTO_H; } tops.push(y); }
  nav.current.tops = tops;
  const trackIndexFromClientY = (clientY: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    const y = clientY - r.top + el.scrollTop;
    if (y < tops[0]) return -1;
    for (let i = 0; i < project.tracks.length; i++) if (y < tops[i + 1]) return i;
    return project.tracks.length + Math.floor((y - tops[project.tracks.length]) / TRACK_H);
  };

  // ---- clip mouse interaction ----
  const startClipDrag = (e: React.PointerEvent, clip: Clip, mode: Drag['mode']) => {
    if (e.button !== 0) return;
    // touch: the first tap selects (the arrangement still scrolls under a finger); a selected clip can then be dragged
    if (e.pointerType === 'touch' && !ui.get().selectedClipIds.includes(clip.id)) {
      e.stopPropagation();
      ui.set({ selectedClipIds: [clip.id], selectedTrackId: clip.trackId, editorTab: 'clip' });
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    let ids = ui.get().selectedClipIds;
    if (e.shiftKey) ids = ids.includes(clip.id) ? ids.filter((i) => i !== clip.id) : [...ids, clip.id];
    else if (!ids.includes(clip.id) || mode !== 'move') ids = [clip.id];
    ui.set({ selectedClipIds: ids, selectedTrackId: clip.trackId, editorTab: 'clip' });
    if (!ids.includes(clip.id)) return;
    const x0 = e.clientX, t0 = trackIndexFromClientY(e.clientY);
    const copy = e.altKey;
    const p0: Project = project;
    let cur: Drag = { mode, ids: mode === 'move' ? ids : [clip.id], dBeat: 0, dTrack: 0, copy };
    let moved = false;
    const mm = (ev: MouseEvent) => {
      const dx = (ev.clientX - x0) / ppb;
      if (Math.abs(ev.clientX - x0) > 3 || Math.abs(trackIndexFromClientY(ev.clientY) - t0) > 0) moved = true;
      if (mode === 'move') {
        let dBeat = snapB(clip.start + dx) - clip.start;
        const minStart = Math.min(...p0.clips.filter((c) => cur.ids.includes(c.id)).map((c) => c.start));
        if (minStart + dBeat < 0) dBeat = -minStart;
        cur = { ...cur, dBeat, dTrack: trackIndexFromClientY(ev.clientY) - t0 };
      } else if (mode === 'l') cur = { ...cur, trimTo: Math.max(0, snapB(clip.start + dx)) };
      else cur = { ...cur, trimTo: snapB(clip.start + clip.length + dx) };
      setDrag(cur);
    };
    const mu = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', mu);
      window.removeEventListener('pointercancel', mu);
      setDrag(null);
      if (!moved) return;
      applyDrag(p0, cur);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    window.addEventListener('pointercancel', mu);
  };

  // ---- box select (like a marquee in an image editor): drag on empty lane space to select every clip the box touches;
  // Shift / Ctrl / Cmd adds to what is already selected. A click without dragging still selects the track and seeks.
  const contentXY = (ev: { clientX: number; clientY: number }) => {
    const el = scrollRef.current!, r = el.getBoundingClientRect();
    return { x: ev.clientX - r.left + el.scrollLeft, y: ev.clientY - r.top + el.scrollTop };
  };
  const startLaneDown = (e: React.PointerEvent, t: Track) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.clip')) return;
    const seekHere = () => { ui.set({ selectedTrackId: t.id, selectedClipIds: [] }); C.seek(snapB(beatFromClientX(e.clientX))); };
    if (e.pointerType === 'touch') { seekHere(); return; } // a finger scrolls the timeline
    e.preventDefault();
    const a = contentXY(e), add = e.shiftKey || e.ctrlKey || e.metaKey, before = ui.get().selectedClipIds;
    let moved = false;
    const hits = (b: { x: number; y: number }) => {
      const x0 = Math.min(a.x, b.x) - headerW, x1 = Math.max(a.x, b.x) - headerW, y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const rows = project.tracks.map((tr, i) => (tops[i] < y1 && tops[i] + TRACK_H > y0 ? tr.id : null)).filter(Boolean);
      return project.clips.filter((c) => rows.includes(c.trackId) && c.start * ppb < x1 && (c.start + c.length) * ppb > x0).map((c) => c.id);
    };
    const mm = (ev: PointerEvent) => {
      const b = contentXY(ev);
      if (!moved && Math.hypot(b.x - a.x, b.y - a.y) < 5) return;
      moved = true;
      setBox({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
      const ids = hits(b);
      ui.set({ selectedClipIds: add ? [...new Set([...before, ...ids])] : ids });
      // keep the box growing when dragging past the visible edge
      const el = scrollRef.current!, r = el.getBoundingClientRect();
      if (ev.clientX > r.right - 24) el.scrollLeft += 16; else if (ev.clientX < r.left + headerW + 24) el.scrollLeft -= 16;
      if (ev.clientY > r.bottom - 24) el.scrollTop += 16; else if (ev.clientY < r.top + RULER_H + 24) el.scrollTop -= 16;
    };
    const mu = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', mu);
      window.removeEventListener('pointercancel', mu);
      setBox(null);
      if (!moved) { seekHere(); return; }
      const ids = ui.get().selectedClipIds;
      const last = project.clips.find((c) => c.id === ids.at(-1));
      if (last) ui.set({ selectedTrackId: last.trackId, editorTab: 'clip' });
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    window.addEventListener('pointercancel', mu);
  };

  // ---- reorder tracks: drag a header (anywhere but its controls; on touch, by the ⋮⋮ grip) up or down
  const startTrackMove = (e: React.PointerEvent, t: Track, grip: boolean) => {
    if (e.button !== 0 || (!grip && e.pointerType === 'touch')) return;
    if (!grip && (e.target as HTMLElement).closest('button, input, select, textarea, label, .auto-toggle, .name input')) return;
    if (grip) e.preventDefault();
    const from = project.tracks.findIndex((x) => x.id === t.id), y0 = e.clientY;
    let to: number | null = null;
    const slotAt = (clientY: number) => {
      const el = scrollRef.current!, y = clientY - el.getBoundingClientRect().top + el.scrollTop;
      let k = 0;
      while (k < project.tracks.length && y > (tops[k] + tops[k + 1]) / 2) k++;
      return k; // insert before track k (k = length: at the bottom)
    };
    const mm = (ev: PointerEvent) => {
      if (to == null && Math.abs(ev.clientY - y0) < 6) return;
      ev.preventDefault();
      to = slotAt(ev.clientY);
      setReorder({ id: t.id, to });
      const el = scrollRef.current!, r = el.getBoundingClientRect();
      if (ev.clientY > r.bottom - 24) el.scrollTop += 12; else if (ev.clientY < r.top + RULER_H + 24) el.scrollTop -= 12;
    };
    const mu = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', mu);
      window.removeEventListener('pointercancel', mu);
      setReorder(null);
      if (to == null || to === from || to === from + 1) return;
      C.moveTrack(t.id, to > from ? to - 1 : to);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    window.addEventListener('pointercancel', mu);
  };

  const targetTrack = (p: Project, c: Clip, dTrack: number): Track | null => {
    const i = p.tracks.findIndex((t) => t.id === c.trackId);
    const t = p.tracks[i + dTrack];
    return t && clipAcceptsTrack(c, t) ? t : p.tracks[i];
  };

  const applyDrag = (p0: Project, d: Drag) => {
    if (d.mode === 'move') {
      if (d.dBeat === 0 && d.dTrack === 0 && !d.copy) return;
      const moved = p0.clips.filter((c) => d.ids.includes(c.id)).map((c) => {
        const base = d.copy ? duplicateClip(c) : { ...c };
        return { ...base, start: c.start + d.dBeat, trackId: targetTrack(p0, c, d.dTrack)!.id } as Clip;
      });
      commit((dr) => {
        if (d.copy) dr.clips.push(...(moved as any));
        else moved.forEach((m) => { const i = dr.clips.findIndex((c) => c.id === m.id); dr.clips[i] = m as any; });
      });
      if (d.copy) ui.set({ selectedClipIds: moved.map((m) => m.id) });
    } else if (d.trimTo != null) {
      const c = p0.clips.find((x) => x.id === d.ids[0])!;
      const dur = c.type === 'audio' ? assetDur[c.assetId] : undefined;
      const next = d.mode === 'l' ? trimClipStart(c, d.trimTo, p0.bpm, dur) : trimClipEnd(c, d.trimTo, p0.bpm, dur);
      commit((dr) => { const i = dr.clips.findIndex((x) => x.id === c.id); dr.clips[i] = next as any; });
    }
  };

  const previewClip = (c: Clip): { clip: Clip; trackId: string } => {
    if (!drag || !drag.ids.includes(c.id)) return { clip: c, trackId: c.trackId };
    if (drag.mode === 'move') return { clip: { ...c, start: c.start + drag.dBeat }, trackId: targetTrack(project, c, drag.dTrack)!.id };
    if (drag.trimTo == null) return { clip: c, trackId: c.trackId };
    const dur = c.type === 'audio' ? assetDur[c.assetId] : undefined;
    return { clip: drag.mode === 'l' ? trimClipStart(c, drag.trimTo, project.bpm, dur) : trimClipEnd(c, drag.trimTo, project.bpm, dur), trackId: c.trackId };
  };
  const clipsByTrack = new Map<string, { clip: Clip; ghost?: boolean }[]>();
  for (const c of project.clips) {
    const pv = previewClip(c);
    if (drag?.copy && drag.ids.includes(c.id)) {
      (clipsByTrack.get(c.trackId) ?? clipsByTrack.set(c.trackId, []).get(c.trackId)!).push({ clip: c });
      (clipsByTrack.get(pv.trackId) ?? clipsByTrack.set(pv.trackId, []).get(pv.trackId)!).push({ clip: pv.clip, ghost: true });
    } else (clipsByTrack.get(pv.trackId) ?? clipsByTrack.set(pv.trackId, []).get(pv.trackId)!).push({ clip: pv.clip });
  }

  // ---- ruler / loop ----
  const onRulerDown = (e: React.PointerEvent) => {
    const b = beatFromClientX(e.clientX);
    const inLoopBar = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top < 13;
    if (!inLoopBar) { C.seek(snapB(b)); return; }
    const L = project.loop;
    const g = (x: number) => Math.max(0, snap(x, sel.snap >= 1 ? sel.snap : 1));
    const nearStart = Math.abs(b - L.start) * ppb < 8, nearEnd = Math.abs(b - L.end) * ppb < 8;
    const inside = b > L.start && b < L.end;
    const startB = g(b);
    const mode = nearStart ? 'start' : nearEnd ? 'end' : inside ? 'move' : 'new';
    let first = true;
    const mm = (ev: MouseEvent) => {
      const x = beatFromClientX(ev.clientX);
      commit((d) => {
        if (mode === 'start') d.loop.start = Math.min(g(x), d.loop.end - 1);
        else if (mode === 'end') d.loop.end = Math.max(g(x), d.loop.start + 1);
        else if (mode === 'move') { const len = L.end - L.start; const s = Math.max(0, g(L.start + x - b)); d.loop.start = s; d.loop.end = s + len; }
        else { const a = startB, z = g(x); d.loop.start = Math.min(a, z); d.loop.end = Math.max(a, z, Math.min(a, z) + 1); d.loop.enabled = true; }
      }, { coalesce: 'loopdrag', history: first ? undefined : undefined });
      first = false;
    };
    const mu = () => { window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', mu); window.removeEventListener('pointercancel', mu); };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    window.addEventListener('pointercancel', mu);
  };

  const ticks: React.ReactNode[] = [];
  for (let b = 0; b <= totalBeats; b++) {
    if (b % bar === 0) ticks.push(<div key={b} className="tick" style={{ left: b * ppb }}>{b / bar + 1}</div>);
    else if (ppb >= 16) ticks.push(<div key={b} className="tick beat" style={{ left: b * ppb }} />);
  }
  const gridBg = {
    backgroundImage: `repeating-linear-gradient(90deg, #2a3040 0 1px, transparent 1px ${ppb * bar}px), repeating-linear-gradient(90deg, #1b1f29 0 1px, transparent 1px ${ppb}px)`,
  };

  // ---- file drop ----
  const onDragOver = (e: React.DragEvent, trackId: string | 'new') => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    setDropTrack(trackId);
  };
  const onDrop = (e: React.DragEvent, trackId: string | 'new') => {
    e.preventDefault();
    e.stopPropagation();
    setDropTrack(null);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) void C.importFiles(files, { trackId: trackId === 'new' ? undefined : trackId, beat: Math.max(0, snapB(beatFromClientX(e.clientX))) });
  };

  return (
    <div className="arrange" ref={scrollRef} data-testid="arrangement" style={{ ['--header-w' as string]: `${headerW}px` }}
      onDragOver={(e) => onDragOver(e, 'new')} onDragLeave={() => setDropTrack(null)} onDrop={(e) => onDrop(e, 'new')}>
      <div className="arrange-inner" style={{ width: headerW + width }}>
        {box && <div className="marquee" data-testid="clip-marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
        {reorder && <div className="track-drop" data-testid="track-drop" style={{ top: tops[reorder.to] - 2 }} />}
        <div className="ruler">
          <div className="corner">
            <select value={sel.snap} onChange={(e) => ui.set({ snap: parseFloat(e.target.value) })} title="Grid snap: where clips land when you drag them">
              <option value={4}>{snapWord}bar</option><option value={1}>{snapWord}beat</option><option value={0.5}>{snapWord}1/8</option>
              <option value={0.25}>{snapWord}1/16</option><option value={0}>{snapWord}off</option>
            </select>
            <button className="ghost" title="Zoom out (or Ctrl/Cmd + scroll, or pinch)" data-testid="zoom-out" onClick={() => zoomTo(ppb / 1.4)}>−</button>
            <button className="ghost" title="Zoom in (or Ctrl/Cmd + scroll, or pinch)" data-testid="zoom-in" onClick={() => zoomTo(ppb * 1.4)}>+</button>
            <button className="ghost" title="Zoom to fit: the selected clips, or the whole song (Shift+Z)" data-testid="zoom-fit" onClick={() => window.dispatchEvent(new CustomEvent('432:zoom-fit'))}>⤢</button>
            <select className="followsel" data-testid="follow-mode" value={follow} onChange={(e) => setFollow(e.target.value as FollowMode)}
              title="Follow playback — Page: turns the page at the edge · Smooth: scrolls under the playhead · Off: stays put so you can work elsewhere (Shift+F)">
              <option value="page">⇥ Page</option><option value="smooth">⇥ Smooth</option><option value="off">⇥ Off</option>
            </select>
          </div>
          <div className="scale" style={{ width }} onPointerDown={onRulerDown} data-testid="ruler">
            <div className="loopbar" title="Drag to set the loop region">
              <div className={`loopregion ${project.loop.enabled ? '' : 'off'}`} style={{ left: project.loop.start * ppb, width: (project.loop.end - project.loop.start) * ppb }} />
            </div>
            {ticks}
          </div>
        </div>
        <SectionStrip project={project} ppb={ppb} width={width} headerW={headerW} />
        {project.tracks.map((t) => (
          <React.Fragment key={t.id}>
          <div className="trackrow">
            <TrackHeader t={t} selected={sel.track === t.id} clipCount={project.clips.filter((c) => c.trackId === t.id).length} autoShown={!!sel.auto[t.id]}
              onReorderDown={(e, grip) => startTrackMove(e, t, grip)} lifted={reorder?.id === t.id}
              onMenu={(x, y, rename) => setCtx({ kind: 'track', x, y, id: t.id, rename })} />
            <div className={`lane ${dropTrack === t.id ? 'drop' : ''} ${sel.track === t.id ? 'sel' : ''}`} style={{ width, ...gridBg, '--tc': t.color } as React.CSSProperties} data-testid={`lane-${t.name}`}
              onDragOver={(e) => onDragOver(e, t.id)} onDrop={(e) => onDrop(e, t.id)}
              onPointerDown={(e) => startLaneDown(e, t)}
              onDoubleClick={(e) => C.createClipAt(t.id, beatFromClientX(e.clientX))}
              onContextMenu={(e) => {
                e.preventDefault();
                const clipEl = (e.target as HTMLElement).closest('[data-clip-id]') as HTMLElement | null;
                const beat = Math.max(0, snapB(beatFromClientX(e.clientX)));
                if (clipEl) {
                  const id = clipEl.dataset.clipId!;
                  if (!ui.get().selectedClipIds.includes(id)) ui.set({ selectedClipIds: [id], selectedTrackId: t.id, selectedNoteIds: [] });
                  setCtx({ kind: 'clip', x: e.clientX, y: e.clientY, id, beat });
                } else {
                  ui.set({ selectedTrackId: t.id });
                  setCtx({ kind: 'lane', x: e.clientX, y: e.clientY, id: t.id, beat });
                }
              }}>
              <LiveTakeView trackId={t.id} ppb={ppb} name={t.name} />
              {(clipsByTrack.get(t.id) ?? []).map(({ clip: c, ghost }) => {
                const isSel = sel.ids.includes(c.id);
                const w = Math.max(4, c.length * ppb);
                const tune = c.type === 'audio' ? clipTuning(c) : null;
                return (
                  <div key={c.id + (ghost ? '-g' : '')} className={`clip ${isSel ? 'sel' : ''}`} data-testid={`clip-${c.name}`} data-clip-id={ghost ? undefined : c.id}
                    style={{ left: c.start * ppb, width: w, background: t.color, opacity: ghost ? 0.6 : 1, filter: c.type === 'audio' ? 'saturate(.8)' : undefined }}
                    onPointerDown={(e) => startClipDrag(e, c, 'move')}
                    onDoubleClick={(e) => { e.stopPropagation(); if (!ghost) C.loopClips(c.id); ui.set({ editorTab: 'clip', mobileView: 'edit', editorCollapsed: false }); }}
                    title={`${c.name} · double-click to loop it · right-click for more`}>
                    <div className="label">{tune && <TuningTag clipId={c.id} status={tune} compact={w < 150} />}<span className="clip-name">{c.name}</span></div>
                    <ClipCanvas clip={c} track={t} width={w} bpm={project.bpm} />
                    <div className="edge l" onPointerDown={(e) => startClipDrag(e, c, 'l')} title="Trim start" />
                    <div className="edge r" onPointerDown={(e) => startClipDrag(e, c, 'r')} title="Trim end" />
                  </div>
                );
              })}
            </div>
          </div>
          {visibleLanes(t, !!sel.auto[t.id]).map((l) => <AutomationRow key={l.id} t={t} lane={l} ppb={ppb} width={width} headerW={headerW} snapTo={sel.snap >= 1 ? 0.25 : sel.snap} />)}
          </React.Fragment>
        ))}
        <AddTrack />
        <Playhead ppb={ppb} />
      </div>
      {ctx && <ArrangeMenu ctx={ctx} project={project} onClose={() => setCtx(null)} />}
      {dropTrack && <div className="droptip">Drop audio or MIDI files {dropTrack === 'new' ? 'to import' : 'onto this track'}</div>}
    </div>
  );
}

function Playhead({ ppb }: { ppb: number }) {
  const headerW = useHeaderW();
  const beat = useStore(ui, (s) => s.playhead);
  const playing = useStore(ui, (s) => s.playing);
  const follow = useStore(ui, (s) => s.follow);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!playing || !ref.current || follow === 'off') return;
    const sc = ref.current.closest('.arrange') as HTMLDivElement | null;
    if (!sc) return;
    const x = headerW + beat * ppb;
    if (follow === 'smooth') sc.scrollLeft = Math.max(0, x - headerW - (sc.clientWidth - headerW) * 0.3); // the playhead rides a third of the way in
    else if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft + headerW) sc.scrollLeft = Math.max(0, x - headerW - 40);
  }, [beat, playing, ppb, follow]);
  return <div ref={ref} className="playhead" style={{ left: headerW + beat * ppb }} />;
}

/** One audio clip's tuning, in words and an icon. A 440 clip that is not converted yet converts with one click. */
function TuningTag({ clipId, status, compact }: { clipId: string; status: keyof typeof TUNING_LOOK; compact?: boolean }) {
  const look = TUNING_LOOK[status];
  const convert = status === 'convert';
  return (
    <span className={`tag tt ${look.cls}${convert ? ' act' : ''}`} title={look.long} data-testid={`tuning-${status}`}
      onPointerDown={convert ? (e) => e.stopPropagation() : undefined}
      onClick={convert ? (e) => { e.stopPropagation(); C.convertClipTo432(clipId); } : undefined}>
      {look.icon}{compact ? '' : ` ${look.short}`}
    </span>
  );
}

type Ctx = { kind: 'clip' | 'lane' | 'track'; x: number; y: number; id: string; beat?: number; rename?: () => void };

/** Right-click menus: a clip, an empty spot on a lane, or a track header (also the track's ⋯ button). */
function ArrangeMenu({ ctx, project, onClose }: { ctx: Ctx; project: Project; onClose: () => void }) {
  const anchor = useMemo(() => new DOMRect(ctx.x, ctx.y, 0, 0), [ctx]);
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
  const Item = ({ k, label, keys, on, disabled, danger }: { k: string; label: string; keys?: string; on: () => void; disabled?: boolean; danger?: boolean }) => (
    <button data-testid={`ctx-${k}`} disabled={disabled} className={danger ? 'danger' : undefined} onClick={on}>{label}{keys && <span className="menu-state">{keys}</span>}</button>
  );
  let body: React.ReactNode = null;
  if (ctx.kind === 'clip') {
    const c = project.clips.find((x) => x.id === ctx.id);
    if (!c) return null;
    const n = ui.get().selectedClipIds.length;
    const many = n > 1 ? ` ${n} clips` : '';
    const tune = c.type === 'audio' ? clipTuning(c) : null;
    body = <>
      <Item k="edit" label={c.type === 'midi' ? 'Edit in piano roll' : c.type === 'drums' ? 'Edit beat' : 'Edit waveform'} on={() => ui.set({ selectedClipIds: [c.id], selectedTrackId: c.trackId, editorTab: 'clip', editorCollapsed: false, mobileView: 'edit' })} />
      {tune === 'convert' && <Item k="convert" label="Convert to 432 Hz" on={() => C.convertClipTo432(c.id)} />}
      {tune === 'converted' && <Item k="unconvert" label="Revert to the original 440 Hz" on={() => C.convertClipTo432(c.id, false)} />}
      <hr />
      <Item k="duplicate" label={`Duplicate${many}`} keys={`${mod}D`} on={() => C.duplicateSelected()} />
      <Item k="copy" label={`Copy${many}`} keys={`${mod}C`} on={() => C.copySelected()} />
      <Item k="split" label="Split at playhead" keys={`${mod}E`} on={() => C.splitSelectedAt()} />
      <Item k="loop" label="Loop this clip" on={() => C.loopClips(c.id)} />
      <hr />
      <Item k="delete" label={`Delete${many}`} keys="Del" danger on={() => C.deleteSelected()} />
    </>;
  } else if (ctx.kind === 'lane') {
    const t = project.tracks.find((x) => x.id === ctx.id);
    if (!t) return null;
    body = <>
      {t.kind !== 'audio' && <Item k="new-clip" label={t.kind === 'drums' ? 'New beat here' : 'New MIDI clip here'} on={() => C.createClipAt(t.id, ctx.beat ?? 0)} />}
      <Item k="paste" label="Paste" keys={`${mod}V`} on={() => C.pasteClipboard()} />
      <Item k="seek" label="Move the playhead here" on={() => C.seek(ctx.beat ?? 0)} />
    </>;
  } else {
    const t = project.tracks.find((x) => x.id === ctx.id);
    if (!t) return null;
    const clips = project.clips.filter((c) => c.trackId === t.id).length;
    body = <>
      <Item k="rename" label="Rename" on={() => ctx.rename?.()} />
      {t.kind !== 'drums' && <Item k="instrument" label={t.kind === 'audio' ? 'Track settings' : 'Instrument'} on={() => ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: t.kind === 'audio' ? 'clip' : 'instrument', editorCollapsed: false })} />}
      <Item k="effects" label="Effects" on={() => ui.set({ selectedTrackId: t.id, editorTab: 'effects', editorCollapsed: false })} />
      <Item k="arm" label={t.armed ? 'Disarm recording' : 'Arm for recording'} on={() => commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x) x.armed = !x.armed; })} />
      <hr />
      <Item k="delete-track" label="Delete track" danger on={() => { if (!clips || window.confirm(`Delete “${t.name}” and its ${clips} clip(s)? (You can undo this.)`)) C.deleteTrack(t.id); }} />
    </>;
  }
  return <Menu anchor={anchor} onClose={onClose}>{body}</Menu>;
}

/** The one place to add a track: pick what you want to make; the track arrives set up, selected, with its editor open. */
function AddTrack() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const Opt = ({ k, icon, label, desc, on }: { k: string; icon: string; label: string; desc: string; on: () => void }) => (
    <button data-testid={`add-${k}`} onClick={on} className="addopt">
      <span className="ao-icon" aria-hidden="true">{icon}</span>
      <span className="ao-text"><b>{label}</b><span className="small faint">{desc}</span></span>
    </button>
  );
  return (
    <div className="addtrack">
      <button className="primary addtrack-btn" data-testid="add-track" aria-haspopup="menu" aria-expanded={!!anchor}
        onClick={(e) => setAnchor((e.currentTarget as HTMLElement).getBoundingClientRect())} title="Add an instrument, drums, a voice track or import a file">+ Add track</button>
      <input ref={file} type="file" multiple hidden accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff,.mid,.midi"
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void C.importFiles(f); }} />
      {anchor && (
        <Menu anchor={anchor} onClose={() => setAnchor(null)}>
          <Opt k="synth" icon="🎹" label="Keys" desc="piano, organ, synth keys" on={() => C.addInstrumentTrack('keys')} />
          <Opt k="bass" icon="〰" label="Bass" desc="synth and recorded basses" on={() => C.addInstrumentTrack('synthbass')} />
          <Opt k="pad" icon="☁" label="Pad" desc="strings, choirs, held chords" on={() => C.addInstrumentTrack('synthpad')} />
          <Opt k="drums" icon="🥁" label="Drums" desc="a kit with a step sequencer and patterns" on={() => C.addTrack('drums')} />
          <Opt k="bells" icon="🔔" label="Bells" desc="bells and gongs from around the world" on={() => C.addBellsTrack()} />
          <Opt k="sampler" icon="◉" label="Sampler" desc="play your own sound across the keyboard" on={() => C.addTrack('sampler')} />
          <hr />
          <Opt k="audio" icon="🎙" label="Voice or audio" desc="armed and ready: press R to record" on={() => C.addVoiceTrack()} />
          <Opt k="import" icon="⇪" label="Import audio or MIDI…" desc="or drag files onto the timeline" on={() => file.current?.click()} />
        </Menu>
      )}
    </div>
  );
}
