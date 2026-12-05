import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { ui } from '../store/ui';
import { decodedNow, getPeaks, onAssetsChanged } from '../audio/assets';
import { clipStretch } from '../core/audioSpec';
import { secPerBeat, snap } from '../core/project';
import type { AudioClip, Project, Take } from '../core/types';
import * as C from '../app/controller';

const LANE_H = 34;

function Lane({ clip, take, project, idx, color }: { clip: AudioClip; take: Take; project: Project; idx: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  const buf = decodedNow(take.assetId);
  const spb = secPerBeat(project.bpm);
  const k = clipStretch(clip, project.bpm);
  const isMain = clip.activeTake === take.id;
  useEffect(() => {
    const cv = ref.current, w = wrap.current;
    if (!cv || !w) return;
    const W = w.clientWidth, H = LANE_H, dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d')!; g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
    const L = clip.length;
    const bx = (b: number) => (b / L) * W;
    // which parts of the clip this take plays: comp regions, or everything not comped when it is the main take
    const comp = clip.comp ?? [];
    g.fillStyle = 'rgba(159,240,212,.16)';
    if (isMain) {
      let pos = 0;
      for (const s of [...comp].sort((x, y) => x.from - y.from)) { if (s.from > pos) g.fillRect(bx(pos), 0, bx(s.from) - bx(pos), H); pos = Math.max(pos, s.to); }
      if (pos < L) g.fillRect(bx(pos), 0, bx(L) - bx(pos), H);
    }
    for (const s of comp) if (s.takeId === take.id) g.fillRect(bx(s.from), 0, bx(s.to) - bx(s.from), H);
    if (buf) {
      const pk = getPeaks(buf, take.assetId, 256);
      g.fillStyle = color;
      for (let px = 0; px < W; px++) {
        const t0 = clip.offset + take.offset + ((px / W) * L * spb) / k, t1 = clip.offset + take.offset + (((px + 1) / W) * L * spb) / k;
        if (t1 <= 0) continue;
        const i0 = Math.max(0, Math.floor((t0 * buf.sampleRate) / pk.per)), i1 = Math.max(i0 + 1, Math.ceil((t1 * buf.sampleRate) / pk.per));
        if (i0 >= pk.min.length) break;
        let lo = 0, hi = 0;
        for (let i = i0; i < Math.min(i1, pk.min.length); i++) { lo = Math.min(lo, pk.min[i]); hi = Math.max(hi, pk.max[i]); }
        g.fillRect(px, H / 2 - hi * H * 0.46, 1, Math.max(1, (hi - lo) * H * 0.46));
      }
    }
    if (drag) { g.fillStyle = 'rgba(232,176,74,.35)'; g.fillRect(bx(Math.min(drag.a, drag.b)), 0, Math.abs(bx(drag.b) - bx(drag.a)), H); }
  });
  const beatAt = (x: number) => {
    const r = wrap.current!.getBoundingClientRect();
    const b = Math.max(0, Math.min(clip.length, ((x - r.left) / r.width) * clip.length));
    const sn = ui.get().snap;
    return sn > 0 ? Math.max(0, Math.min(clip.length, snap(b, sn))) : b;
  };
  const onDown = (e: React.MouseEvent) => {
    const a = beatAt(e.clientX);
    let cur = { a, b: a };
    setDrag(cur);
    const mm = (ev: MouseEvent) => { cur = { a, b: beatAt(ev.clientX) }; setDrag(cur); };
    const mu = () => {
      window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu);
      setDrag(null);
      const from = Math.min(cur.a, cur.b), to = Math.max(cur.a, cur.b);
      if (to - from >= 1 / 64) C.setCompRegion(clip.id, from, to, take.id);
    };
    window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
  };
  return (
    <div className="takelane" data-testid={`take-${idx}`}>
      <div className="takehead">
        <span className={isMain ? 'on' : ''} title={isMain ? 'Main take (plays wherever nothing is comped)' : ''}>{take.name}</span>
        <button title="Audition this take alone" onClick={() => void C.auditionTake(clip.id, take.id)} data-testid={`take-play-${idx}`}>▶</button>
        <button title="Make this the main take" onClick={() => C.setActiveTake(clip.id, take.id)} className={isMain ? 'on' : ''}>Main</button>
      </div>
      <div className="takewave" ref={wrap} onMouseDown={onDown}><canvas ref={ref} /></div>
    </div>
  );
}

/** Take lanes for a comp clip: drag across a lane to comp that section from it. Originals are never altered. */
export function TakeLanes({ clip, project, color }: { clip: AudioClip; project: Project; color: string }) {
  const [, tick] = useState(0);
  useEffect(() => onAssetsChanged(() => tick((n) => n + 1)), []);
  const playing = useStore(ui, (s) => s.playing);
  if (!clip.takes?.length) return null;
  return (
    <div className="takes">
      <div className="row small">
        <b>Takes</b><span className="faint">· {clip.takes.length} lanes · drag across a lane to use that section · highlighted = what plays</span>
        <div className="grow" />
        <button onClick={() => void C.auditionTake(clip.id, null)} data-testid="comp-play">{playing ? '■' : '▶'} Comp</button>
        <button onClick={() => C.setActiveTake(clip.id, clip.activeTake ?? clip.takes![0].id, true)} disabled={!clip.comp?.length}>Clear comp</button>
      </div>
      {clip.takes.map((t, i) => <Lane key={t.id} clip={clip} take={t} project={project} idx={i} color={color} />)}
    </div>
  );
}
