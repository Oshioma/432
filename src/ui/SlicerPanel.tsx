import React, { useEffect, useRef, useState } from 'react';
import { decodedNow, getPeaks, onAssetsChanged } from '../audio/assets';
import { getEngine } from '../audio/engine';
import * as C from '../app/controller';
import { sliceBounds, sliceRange } from '../core/slicer';
import type { Track } from '../core/types';
import { FilePick } from './common';

/**
 * Pad sampler slicer: load a loop (or chop a clip), edit slice markers on the waveform,
 * map slices to pads and build a pattern that replays the loop at the project tempo.
 */
export function SlicerPanel({ t }: { t: Track }) {
  const sl = t.drums?.slicer;
  const [, tick] = useState(0);
  useEffect(() => onAssetsChanged(() => tick((n) => n + 1)), []);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [sel, setSel] = useState<number | null>(null);
  const buf = sl ? decodedNow(sl.assetId) : null;

  useEffect(() => {
    const cv = cvRef.current, wrap = wrapRef.current;
    if (!cv || !wrap || !buf || !sl) return;
    const W = wrap.clientWidth, H = wrap.clientHeight, dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d')!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, W, H);
    const { s0, e0 } = sliceRange(sl, buf.duration);
    const x = (sec: number) => ((sec - s0) / (e0 - s0)) * W;
    const pk = getPeaks(buf, sl.assetId, 128);
    const mid = H / 2;
    const bounds = sliceBounds(sl, buf.duration);
    bounds.forEach((b, i) => { g.fillStyle = i % 2 ? 'rgba(122,156,240,.07)' : 'rgba(232,176,74,.07)'; g.fillRect(x(b.start), 0, x(b.end) - x(b.start), H); });
    g.fillStyle = t.color;
    for (let px = 0; px < W; px++) {
      const a = s0 + (px / W) * (e0 - s0), b = s0 + ((px + 1) / W) * (e0 - s0);
      const i0 = Math.floor((a * buf.sampleRate) / pk.per), i1 = Math.max(i0 + 1, Math.ceil((b * buf.sampleRate) / pk.per));
      let lo = 0, hi = 0;
      for (let i = i0; i < Math.min(i1, pk.min.length); i++) { lo = Math.min(lo, pk.min[i]); hi = Math.max(hi, pk.max[i]); }
      g.fillRect(px, mid - hi * mid * 0.92, 1, Math.max(1, (hi - lo) * mid * 0.92));
    }
    bounds.forEach((b, i) => {
      const X = x(b.start);
      g.fillStyle = sel === i ? '#9ff0d4' : '#fff';
      g.fillRect(X - 0.5, 0, 1.5, H);
      g.fillRect(X - 5, 0, 10, 9);
      g.font = '10px system-ui'; g.fillText(String(i + 1), X + 4, H - 4);
    });
  });

  if (!sl) {
    return (
      <div className="box" style={{ minWidth: 300 }}>
        <h4>Slicer</h4>
        <span className="small dim">Load a drum loop to chop it onto pads. The original audio is kept untouched; slices are start/end points.</span>
        <FilePick accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff" onFiles={(f) => void C.loadSlicerLoop(t.id, f[0])}>Load loop to slice…</FilePick>
        <span className="small faint">Or select an audio clip and use “Chop to pads” in its waveform editor.</span>
      </div>
    );
  }

  const dur = buf?.duration ?? 0;
  const { s0, e0 } = buf ? sliceRange(sl, dur) : { s0: 0, e0: 1 };
  const secAt = (clientX: number) => { const r = wrapRef.current!.getBoundingClientRect(); return s0 + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (e0 - s0); };
  const onDown = (e: React.MouseEvent) => {
    if (!buf) return;
    const r = wrapRef.current!.getBoundingClientRect();
    const X = (sec: number) => ((sec - s0) / (e0 - s0)) * r.width;
    const px = e.clientX - r.left;
    const bounds = sliceBounds(sl, dur);
    const hit = sl.markers.findIndex((m) => Math.abs(X(m) - px) < 6);
    if (hit >= 0 && sl.markers[hit] > s0 + 1e-6) {
      if (e.detail >= 2 || e.button === 2) { C.setSlicer(t.id, (s) => { s.markers.splice(hit, 1); }); return; }
      const key = `mk-${Date.now()}`;
      const mm = (ev: MouseEvent) => { const v = secAt(ev.clientX); C.setSlicer(t.id, (s) => { s.markers[hit] = Math.max(s0 + 0.01, Math.min(e0 - 0.01, v)); s.markers.sort((a, b) => a - b); }, key); };
      const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
      window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
      return;
    }
    const sec = secAt(e.clientX);
    if (e.shiftKey) { C.setSlicer(t.id, (s) => { s.markers.push(sec); s.markers.sort((a, b) => a - b); }); return; }
    // click a slice: audition it (and select it)
    const idx = bounds.findIndex((b) => sec >= b.start && sec < b.end);
    setSel(idx);
    const padIdx = t.drums!.pads.findIndex((p) => p.assetId === sl.assetId && Math.abs((p.start ?? -1) - bounds[idx]?.start) < 1e-6);
    if (padIdx >= 0) void getEngine().noteOn(t.id, padIdx, 0.9);
  };
  const n = buf ? sliceBounds(sl, dur).length : 0;
  return (
    <div className="box slicer" style={{ minWidth: 420, flex: 1 }}>
      <div className="row small"><h4 style={{ margin: 0 }}>Slicer</h4><span className="faint">{sl.name} · {n} slices · {(e0 - s0).toFixed(2)} s</span>
        <div className="grow" /><span className="faint">Shift-click adds · drag moves · double-click removes</span></div>
      <div className="canvaswrap" ref={wrapRef} onMouseDown={onDown} onContextMenu={(e) => e.preventDefault()} style={{ height: 90 }} data-testid="slicer-wave">
        {buf ? <canvas ref={cvRef} /> : <div className="empty-ed">Decoding…</div>}
      </div>
      <div className="row small" style={{ flexWrap: 'wrap' }}>
        <span>Auto:</span>
        <button onClick={() => void C.autoSlice(t.id, 'transients')} data-testid="slice-transients">Transients</button>
        <button onClick={() => void C.autoSlice(t.id, 'beats')}>Beats</button>
        <button onClick={() => void C.autoSlice(t.id, 8)}>8</button>
        <button onClick={() => void C.autoSlice(t.id, 16)}>16</button>
        <label className="row">Source BPM
          <input type="number" min={30} max={300} step={0.01} value={sl.sourceBpm} style={{ width: 70 }} data-testid="slicer-bpm"
            onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 30 && v <= 300) C.setSlicer(t.id, (s) => { s.sourceBpm = v; }, `sbpm-${t.id}`); }} />
        </label>
        <label className="row">Bars
          <select value={sl.bars} onChange={(e) => { const b = parseInt(e.target.value); C.setSlicer(t.id, (s) => { s.bars = b; s.sourceBpm = Math.round(((b * 240) / (e0 - s0)) * 100) / 100; }); }}>
            {[1, 2, 4, 8].map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
      </div>
      <div className="row small">
        <button className="primary" onClick={() => void C.mapSlicesToPads(t.id)} data-testid="map-slices">Map slices to pads</button>
        <button onClick={() => void C.buildSlicePattern(t.id)} data-testid="slice-pattern">Build pattern at playhead</button>
        <FilePick accept="audio/*" onFiles={(f) => void C.loadSlicerLoop(t.id, f[0])}>Load another loop…</FilePick>
      </div>
      <span className="small faint">Slice pads are tempo-matched from {sl.sourceBpm} BPM to the project tempo and keep their pitch; tune each pad independently.</span>
    </div>
  );
}
