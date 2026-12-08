import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { useDraft } from '../lib/draft';
import { projectStore, commit } from '../store/projectStore';
import { idb } from '../store/db';
import { ui } from '../store/ui';
import { syncStore, refreshCloudList, STATE_LABEL, type BackupState } from '../cloud/sync';
import * as C from '../app/controller';
import { DEMOS } from '../audio/demos';
import type { Project } from '../core/types';

/**
 * “My songs”: what opens when you click the song name. Every song on this device (and, signed in, the ones in your
 * cloud backup that aren't here yet), newest first, one click to open; plus New / Save / Save As / Rename, the
 * demos, backups and help. “Manage songs & backups…” opens the full Projects window (delete, revision history).
 */
interface Row { id: string; name: string; updated: number; detail: string; state: BackupState | 'cloud-only'; local: boolean }

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} day${d > 1 ? 's' : ''} ago` : new Date(t).toLocaleDateString();
};
const ICON: Record<Row['state'], string> = { 'backed-up': '☁', 'backing-up': '⟳', queued: '⟳', failed: '!', conflict: '!', local: '', 'other-account': '', 'cloud-only': '☁' };

export function SongsPanel({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const project = useStore(projectStore, (s) => s.project);
  const { user, cloudList, status } = useStore(syncStore, (s) => ({ user: s.user, cloudList: s.cloudList, status: s.status }));
  const [local, setLocal] = useState<Project[]>([]);
  const [q, setQ] = useDraft('songs-search');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void idb.listProjects().then(setLocal);
    if (user) void refreshCloudList().catch(() => {});
  }, [user, project?.id]);
  useEffect(() => {
    const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const t = setTimeout(() => window.addEventListener('mousedown', out));
    window.addEventListener('keydown', esc, true);
    return () => { clearTimeout(t); window.removeEventListener('mousedown', out); window.removeEventListener('keydown', esc, true); };
  }, [onClose]);
  if (!project) return null;

  const localIds = new Set(local.map((p) => p.id));
  const rows: Row[] = [
    ...local.map((p) => ({
      id: p.id, name: p.id === project.id ? project.name : p.name, updated: p.id === project.id ? Math.max(p.updatedAt, project.updatedAt) : p.updatedAt,
      detail: `${p.tracks.length} tracks · ${p.bpm} BPM`, state: (status[p.id]?.state ?? 'local') as BackupState, local: true,
    })),
    ...cloudList.filter((c) => !localIds.has(c.id)).map((c) => ({ id: c.id, name: c.name, updated: Date.parse(c.updated_at), detail: 'in your cloud backup', state: 'cloud-only' as const, local: false })),
  ].sort((a, b) => b.updated - a.updated);
  const term = q.trim().toLowerCase();
  const shown = term ? rows.filter((r) => r.name.toLowerCase().includes(term)) : rows;

  const run = (fn: () => void) => () => { onClose(); fn(); };
  const open = (r: Row) => {
    onClose();
    if (r.id === project.id) return;
    if (r.local) void C.openProject(r.id); else void C.openCloudProject(r.id);
  };
  const saveAs = () => {
    const n = window.prompt('Save a copy of this song as…', C.isUntitled(project.name) ? '' : `${project.name} copy`);
    if (n?.trim()) void C.saveProjectAs(n);
  };
  const rename = () => {
    const n = window.prompt('Rename this song', C.isUntitled(project.name) ? '' : project.name);
    if (n?.trim()) commit((d) => { d.name = n.trim().slice(0, 120); });
  };
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - 428));

  return (
    <div ref={ref} className="songs" style={{ left, top: anchor.bottom + 4 }} data-testid="songs-panel" role="dialog" aria-label="My songs">
      <div className="songs-head">
        <b>My songs</b><span className="faint small">{rows.length}</span>
        <span className="grow" />
        <button className="primary" onClick={run(() => void C.newProject('empty'))} data-testid="songs-new">+ New empty project</button>
      </div>
      <input type="search" placeholder="Find a song" value={q} onChange={(e) => setQ(e.target.value)} data-testid="songs-search" aria-label="Find a song" />
      <div className="songs-list">
        {shown.map((r) => (
          <button key={r.id} className={`songs-row ${r.id === project.id ? 'on' : ''}`} onClick={() => open(r)} data-testid={`song-${r.name}`}
            title={r.state === 'cloud-only' ? 'In your cloud backup — opens and downloads to this device' : STATE_LABEL[r.state as BackupState]}>
            <span className="songs-icon">♫</span>
            <span className="songs-name"><b>{r.name}</b><span className="faint small">{r.id === project.id ? 'open now · ' : ''}{ago(r.updated)} · {r.detail}</span></span>
            <span className={`songs-state ${r.state}`}>{ICON[r.state]}</span>
          </button>
        ))}
        {!shown.length && <div className="faint small songs-empty">{term ? `No song called “${q}”` : 'No songs yet'}</div>}
      </div>
      <div className="songs-actions">
        <button onClick={run(() => void C.saveNowWithFeedback())} data-testid="save-now">Save<span className="faint small">Ctrl+S</span></button>
        <button onClick={run(saveAs)} data-testid="save-as">Save As…<span className="faint small">Ctrl+⇧+S</span></button>
        <button onClick={run(rename)} data-testid="songs-rename">Rename…</button>
      </div>
      <div className="songs-demos">
        <span className="faint small">Demos</span>
        {Object.entries(DEMOS).map(([k, d]) => <button key={k} className="ghost small" title={d.blurb} data-testid={`demo-${k}`} onClick={run(() => void C.newProject('demo', undefined, k))}>{k}</button>)}
      </div>
      <div className="songs-foot">
        <button className="ghost" onClick={run(() => ui.set({ dialog: 'projects' }))} data-testid="songs-manage">Manage songs & backups…</button>
        <button className="ghost" onClick={run(() => void C.downloadBackup())}>Download project backup (.zip)</button>
        <button className="ghost" onClick={run(() => ui.set({ dialog: 'projects' }))}>Restore backup…</button>
        <button className="ghost" onClick={run(() => ui.set({ dialog: 'help' }))}>Keyboard shortcuts & help</button>
        {!user && <button className="ghost" onClick={run(() => ui.set({ dialog: 'account' }))}>Sign in to back up every song and sound</button>}
      </div>
    </div>
  );
}
