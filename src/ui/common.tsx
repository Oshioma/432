import React, { useEffect, useRef, useState } from 'react';
import type { TuningStatus } from '../core/tuningStatus';

export function StatusChip({ s }: { s: TuningStatus }) {
  return <span className={`status ${s.tone}`} title={s.detail}>{s.label}</span>;
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" style={wide ? { width: 'min(980px, 96vw)' } : undefined} role="dialog" aria-label={title}>
        <header><h3>{title}</h3><button className="ghost" onClick={onClose} aria-label="Close">✕</button></header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}

/** A labelled slider. With `def`, a ↺ button (and double-clicking the slider) puts it back to its default. */
export function Knob({ label, value, min, max, step = 0.01, onChange, fmt, coalesce, def, testid }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string; coalesce?: string; def?: number; testid?: string;
}) {
  void coalesce;
  const changed = def != null && Math.abs(value - def) > step / 2;
  return (
    <label className="knob" data-testid={testid}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))}
        onDoubleClick={() => { if (changed) onChange(def!); }} title={def != null ? 'Double-click to reset' : undefined} />
      <span className="mono">{fmt ? fmt(value) : value.toFixed(2)}</span>
      {def != null
        ? <button type="button" className="ghost reset" data-testid={testid ? `${testid}-reset` : undefined} disabled={!changed} title={changed ? `Back to ${fmt ? fmt(def) : def}` : 'At its default'}
            onClick={(e) => { e.preventDefault(); onChange(def); }}>↺</button>
        : <span />}
    </label>
  );
}

/** ↺ for a setting that isn't a slider (a menu): shown when it differs from its default. */
export function ResetButton({ changed, onReset, what, testid }: { changed: boolean; onReset: () => void; what: string; testid?: string }) {
  return <button type="button" className="ghost reset" data-testid={testid} disabled={!changed} title={changed ? `Back to ${what}` : 'At its default'} onClick={onReset}>↺</button>;
}

export function Menu({ anchor, onClose, children }: { anchor: DOMRect; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose(); } };
    setTimeout(() => window.addEventListener('mousedown', h));
    window.addEventListener('keydown', k, true); // Esc closes the menu before anything else hears it
    return () => { window.removeEventListener('mousedown', h); window.removeEventListener('keydown', k, true); };
  }, [onClose]);
  // keep the menu on screen: flip it above its anchor when there is no room below
  const [top, setTop] = useState(anchor.bottom + 4);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const hgt = el.offsetHeight;
    if (anchor.bottom + 4 + hgt > window.innerHeight - 8) setTop(Math.max(8, Math.min(anchor.top - 4 - hgt, window.innerHeight - 8 - hgt)));
  }, [anchor]);
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - 250));
  return <div ref={ref} className="menu" role="menu" style={{ left, top, position: 'fixed' }} onClick={onClose}>{children}</div>;
}

export function useMenu() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  return {
    anchor,
    open: (e: React.MouseEvent) => setAnchor((e.currentTarget as HTMLElement).getBoundingClientRect()),
    close: () => setAnchor(null),
  };
}

export function FilePick({ accept, onFiles, children, className, multiple, title }: {
  accept: string; onFiles: (f: File[]) => void; children: React.ReactNode; className?: string; multiple?: boolean; title?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={className} title={title} onClick={() => ref.current?.click()}>{children}</button>
      <input ref={ref} type="file" accept={accept} multiple={multiple} style={{ display: 'none' }}
        onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) onFiles(f); }} />
    </>
  );
}

export const fmtCents = (c: number) => `${c >= 0 ? '+' : '−'}${Math.abs(c).toFixed(2)} ¢`;
