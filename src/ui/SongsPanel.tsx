import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { useDraft } from '../lib/draft';
import { projectStore, commit } from '../store/projectStore';
import { idb } from '../store/db';
import { ui } from '../store/ui';
import { library, folders as foldersOf, saveFolder, moveSong, renameItem, deleteItem } from '../store/library';
import { syncStore, refreshCloudList, STATE_LABEL, type BackupState } from '../cloud/sync';
import * as C from '../app/controller';
import { DEMOS } from '../audio/demos';
import type { Project } from '../core/types';

/**
 * “My songs”: what opens when you click the song name. A tree, so a long list stays tidy:
 *   ▾ Recent      the last few songs opened on this device
 *   ▾ My songs    your folders (each opens and closes), then the songs that aren't in a folder
 * Every song on this device (and, signed in, the ones in your cloud backup that aren't here yet), one click to open.
 * Folders are library items, so they sync to your account like kits and patterns. Which groups are open is remembered
 * on this device. Searching flattens the tree. Plus New / Save / Save As / Rename, the demos, backups and help.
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
const RECENT_SHOWN = 5;

// which groups are open: a display preference for this device (not a form, nothing typed)
const OPEN_KEY = '432studio:songs-tree';
const readOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}'); } catch { return {}; } };
const DEFAULT_OPEN = (key: string) => key === 'recent' || key === 'mine'; // folders start closed
const DRAG = 'application/x-432-song';

export function SongsPanel({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const project = useStore(projectStore, (s) => s.project);
  const { user, cloudList, status } = useStore(syncStore, (s) => ({ user: s.user, cloudList: s.cloudList, status: s.status }));
  const libItems = useStore(library, (s) => s.items);
  const [local, setLocal] = useState<Project[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(readOpen);
  const [menu, setMenu] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [q, setQ] = useDraft('songs-search');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void idb.listProjects().then(setLocal);
    void C.recentSongs().then(setRecent);
    if (user) void refreshCloudList().catch(() => {});
  }, [user, project?.id]);
  useEffect(() => {
    const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (menu) setMenu(null); else onClose();
    };
    const t = setTimeout(() => window.addEventListener('mousedown', out));
    window.addEventListener('keydown', esc, true);
    return () => { clearTimeout(t); window.removeEventListener('mousedown', out); window.removeEventListener('keydown', esc, true); };
  }, [onClose, menu]);
  if (!project) return null;

  const localIds = new Set(local.map((p) => p.id));
  const rows: Row[] = [
    ...local.map((p) => ({
      id: p.id, name: p.id === project.id ? project.name : p.name, updated: p.id === project.id ? Math.max(p.updatedAt, project.updatedAt) : p.updatedAt,
      detail: `${p.tracks.length} tracks · ${p.bpm} BPM`, state: (status[p.id]?.state ?? 'local') as BackupState, local: true,
    })),
    ...cloudList.filter((c) => !localIds.has(c.id)).map((c) => ({ id: c.id, name: c.name, updated: Date.parse(c.updated_at), detail: 'in your cloud backup', state: 'cloud-only' as const, local: false })),
  ].sort((a, b) => b.updated - a.updated);
  const byId = new Map(rows.map((r) => [r.id, r]));

  const folders = foldersOf(libItems);
  const folderOf = new Map<string, (typeof folders)[number]>();
  for (const f of folders) for (const id of f.data.songs) if (!folderOf.has(id) && byId.has(id)) folderOf.set(id, f);
  const inFolder = (fid: string) => rows.filter((r) => folderOf.get(r.id)?.id === fid);
  const unfiled = rows.filter((r) => !folderOf.has(r.id));
  const recentRows = recent.map((id) => byId.get(id)).filter((r): r is Row => !!r).slice(0, RECENT_SHOWN);

  const term = q.trim().toLowerCase();
  const found = term ? rows.filter((r) => r.name.toLowerCase().includes(term)) : [];

  const isOpen = (key: string) => openMap[key] ?? DEFAULT_OPEN(key);
  const setOpen = (key: string, v: boolean) => setOpenMap((m) => {
    const next = { ...m, [key]: v };
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* private mode: just not remembered */ }
    return next;
  });
  const toggle = (key: string) => setOpen(key, !isOpen(key));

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
  const newFolder = async (songId?: string) => {
    setMenu(null);
    const n = window.prompt('Name the new folder', '');
    if (!n?.trim()) return;
    const f = await saveFolder(n);
    if (songId) await moveSong(songId, f.id);
    setOpen('mine', true);
    setOpen(f.id, true);
  };
  const moveTo = async (songId: string, folderId: string | null) => {
    setMenu(null);
    await moveSong(songId, folderId);
    if (folderId) setOpen(folderId, true);
  };
  const renameFolder = (fid: string, name: string) => {
    setMenu(null);
    const n = window.prompt('Rename this folder', name);
    if (n?.trim()) void renameItem(fid, n);
  };
  const removeFolder = (fid: string, name: string, n: number) => {
    setMenu(null);
    if (window.confirm(`Delete the folder “${name}”?${n ? ` Its ${n} song${n > 1 ? 's' : ''} stay${n > 1 ? '' : 's'} in My songs — no song is deleted.` : ''}`)) void deleteItem(fid);
  };

  // desktop: drag a song onto a folder (or onto “My songs” to take it out of its folder)
  const dropProps = (target: string, folderId: string | null) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropOn(target); } },
    onDragLeave: () => setDropOn((d) => (d === target ? null : d)),
    onDrop: (e: React.DragEvent) => { const id = e.dataTransfer.getData(DRAG); setDropOn(null); if (id) { e.preventDefault(); void moveTo(id, folderId); } },
  });

  const song = (r: Row, where: 'tree' | 'recent' | 'found') => {
    const mkey = `${where}:${r.id}`, fold = folderOf.get(r.id);
    const detail = where === 'found' && fold ? `in ${fold.name} · ` : '';
    return (
      <div key={mkey} className="songs-item" draggable={where === 'tree'} onDragStart={(e) => { e.dataTransfer.setData(DRAG, r.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <div className="songs-line">
          <button className={`songs-row ${where === 'recent' ? 'recent' : ''} ${r.id === project.id ? 'on' : ''}`} onClick={() => open(r)} data-testid={`${where === 'recent' ? 'recent' : 'song'}-${r.name}`}
            title={r.state === 'cloud-only' ? 'In your cloud backup — opens and downloads to this device' : STATE_LABEL[r.state as BackupState]}>
            <span className="songs-icon">♫</span>
            <span className="songs-name"><b>{r.name}</b><span className="faint small">{r.id === project.id ? 'open now · ' : ''}{detail}{ago(r.updated)} · {r.detail}</span></span>
            <span className={`songs-state ${r.state}`}>{ICON[r.state]}</span>
          </button>
          {where !== 'recent' && (
            <button className={`ghost songs-more ${menu === mkey ? 'on' : ''}`} title="Move to a folder" aria-label={`Move “${r.name}” to a folder`}
              onClick={() => setMenu(menu === mkey ? null : mkey)} data-testid={`songmenu-${r.name}`}>⋯</button>
          )}
        </div>
        {menu === mkey && (
          <div className="songs-menu" data-testid="songs-move-menu">
            <span className="faint small">Move “{r.name}” to</span>
            <button className={!fold ? 'on' : ''} onClick={() => void moveTo(r.id, null)} data-testid="move-none">♫ My songs (no folder){!fold ? ' ✓' : ''}</button>
            {folders.map((f) => (
              <button key={f.id} className={fold?.id === f.id ? 'on' : ''} onClick={() => void moveTo(r.id, f.id)} data-testid={`move-${f.name}`}>
                📁 {f.name}{fold?.id === f.id ? ' ✓' : ''}
              </button>
            ))}
            <button onClick={() => void newFolder(r.id)} data-testid="move-new">+ New folder…</button>
          </div>
        )}
      </div>
    );
  };

  const groupHead = (key: string, label: React.ReactNode, count: number, extra?: React.ReactNode, drop?: ReturnType<typeof dropProps>, testid = `group-${key}`) => (
    <div className={`songs-group ${dropOn === key ? 'drop' : ''}`} {...drop}>
      <button className="songs-toggle" onClick={() => toggle(key)} aria-expanded={isOpen(key)} data-testid={testid}>
        <span className="songs-caret">{isOpen(key) ? '▾' : '▸'}</span>{label}<span className="faint small">{count}</span>
      </button>
      {extra}
    </div>
  );

  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - 428));

  return (
    <div ref={ref} className="songs" style={{ left, top: anchor.bottom + 4 }} data-testid="songs-panel" role="dialog" aria-label="My songs">
      <div className="songs-head">
        <b>Songs</b><span className="faint small">{rows.length}</span>
        <span className="grow" />
        <button className="primary" onClick={run(() => void C.newProject('empty'))} data-testid="songs-new">+ New empty project</button>
      </div>
      <input type="search" placeholder="Find a song" value={q} onChange={(e) => setQ(e.target.value)} data-testid="songs-search" aria-label="Find a song" />
      <div className="songs-list">
        {term ? (
          <>
            {found.map((r) => song(r, 'found'))}
            {!found.length && <div className="faint small songs-empty">No song called “{q}”</div>}
          </>
        ) : (
          <>
            {recentRows.length > 0 && (
              <div className="songs-section">
                {groupHead('recent', <b>Recent</b>, recentRows.length)}
                {isOpen('recent') && <div className="songs-sub">{recentRows.map((r) => song(r, 'recent'))}</div>}
              </div>
            )}
            <div className="songs-section">
              {groupHead('mine', <b>My songs</b>, rows.length,
                <button className="ghost small" onClick={() => void newFolder()} data-testid="songs-new-folder" title="Make a folder to sort your songs into">+ Folder</button>,
                dropProps('mine', null))}
              {isOpen('mine') && (
                <div className="songs-sub">
                  {folders.map((f) => {
                    const list = inFolder(f.id), fkey = `folder:${f.id}`;
                    const hasOpen = list.some((r) => r.id === project.id);
                    return (
                      <div key={f.id} className="songs-folder">
                        {groupHead(f.id, <span className="songs-fname">📁 {f.name}{hasOpen && !isOpen(f.id) ? <span className="songs-dot" title="The song that's open now is in here" /> : null}</span>, list.length,
                          <button className={`ghost songs-more ${menu === fkey ? 'on' : ''}`} title="Rename or delete this folder" aria-label={`Folder “${f.name}” options`}
                            onClick={() => setMenu(menu === fkey ? null : fkey)} data-testid={`foldermenu-${f.name}`}>⋯</button>,
                          dropProps(f.id, f.id), `folder-${f.name}`)}
                        {menu === fkey && (
                          <div className="songs-menu">
                            <button onClick={() => renameFolder(f.id, f.name)} data-testid="folder-rename">Rename folder…</button>
                            <button onClick={() => removeFolder(f.id, f.name, list.length)} data-testid="folder-delete">Delete folder (keeps its songs)</button>
                          </div>
                        )}
                        {isOpen(f.id) && (
                          <div className="songs-sub">
                            {list.map((r) => song(r, 'tree'))}
                            {!list.length && <div className="faint small songs-empty">Empty — use ⋯ on a song to file it here</div>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {unfiled.map((r) => song(r, 'tree'))}
                  {!rows.length && <div className="faint small songs-empty">No songs yet</div>}
                </div>
              )}
            </div>
          </>
        )}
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
        {!user && <button className="ghost" onClick={run(() => ui.set({ dialog: 'account' }))}>Sign in to back up every song, sound and folder</button>}
      </div>
    </div>
  );
}
