import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { useDraft } from '../lib/draft';
import { projectStore, commit } from '../store/projectStore';
import { idb } from '../store/db';
import { ui } from '../store/ui';
import { library, myTemplates, folders as foldersOf, saveFolder, moveSong, renameItem, deleteItem } from '../store/library';
import { syncStore, refreshCloudList, STATE_LABEL, keepSongsOffline, keepState, songsKept, type BackupState } from '../cloud/sync';
import * as C from '../app/controller';
import { DEMOS } from '../audio/demos';
import { TEMPLATES } from '../core/templates';
import type { Project } from '../core/types';

/**
 * The song menu: what opens when you click the song name. A classic menu with fly-outs:
 *   ♫ My Tunes     ▸   hover (or click / tap) and your songs open to the right
 *   ★ Demo songs   ▸   the demo songs, the same way
 *   ─────────────
 *   New empty project · Save · Save As… · Rename…
 *   ─────────────
 *   Manage songs & backups · Download backup · Restore · Help · Sign in
 * The My Tunes fly-out is a tree, so a long list stays tidy:
 *   ▾ Recent      the last few songs opened on this device
 *   ▾ All tunes   your folders (each opens and closes), then the songs that aren't in a folder
 * Every song on this device (and, signed in, the ones in your cloud backup that aren't here yet), one click to open.
 * Folders are library items, so they sync to your account like kits and patterns. Which groups are open is remembered
 * on this device. Searching flattens the tree. Demo songs are left out of My Tunes (they're under Demo songs) until you
 * give one a name of your own with Save As or Rename. On a phone the fly-out opens in place of the menu, with a Back button.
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
// demo songs live under “Demo songs”, not in My Tunes: a song still carrying a demo's own name is left out
// (Save As or Rename gives it a name of yours, and then it shows)
const DEMO_NAMES = new Set(Object.keys(DEMOS).map((k) => `Demo · ${k}`));
const isDemo = (name: string) => DEMO_NAMES.has(name.trim());

// which groups are open: a display preference for this device (not a form, nothing typed)
const OPEN_KEY = '432studio:songs-tree';
const readOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}'); } catch { return {}; } };
const DEFAULT_OPEN = (key: string) => key === 'recent' || key === 'mine'; // folders start closed
const DRAG = 'application/x-432-song';

export function SongsPanel({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const project = useStore(projectStore, (s) => s.project);
  const { user, cloudList, status } = useStore(syncStore, (s) => ({ user: s.user, cloudList: s.cloudList, status: s.status }));
  const libItems = useStore(library, (s) => s.items);
  const mine = myTemplates(libItems);
  const [local, setLocal] = useState<Project[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(readOpen);
  const [menu, setMenu] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [sub, setSub] = useState<'tunes' | 'demos' | null>(null);
  const hoverT = useRef<number>();
  useEffect(() => () => window.clearTimeout(hoverT.current), []);
  // hover intent: a fly-out opens at once, but switching or closing waits a moment, so a slightly diagonal move
  // from “My Tunes” over to its songs doesn't flick to the next item
  const hoverTo = (next: 'tunes' | 'demos' | null) => {
    if (!window.matchMedia('(hover: hover)').matches) return; // touch: tap opens, nothing on hover
    window.clearTimeout(hoverT.current);
    if (sub === null && next) { setSub(next); return; }
    if (next === sub) return;
    hoverT.current = window.setTimeout(() => setSub(next), next ? 140 : 320);
  };
  const keepSub = () => window.clearTimeout(hoverT.current);
  const [q, setQ] = useDraft('songs-search');
  const ref = useRef<HTMLDivElement>(null);

  const keeping = useStore(keepState, (k) => k.running);
  useEffect(() => {
    const h = () => void idb.listProjects().then(setLocal);
    songsKept.addEventListener('change', h);
    return () => songsKept.removeEventListener('change', h);
  }, []);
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
      if (menu) setMenu(null); else if (sub) setSub(null); else onClose();
    };
    const t = setTimeout(() => window.addEventListener('mousedown', out));
    window.addEventListener('keydown', esc, true);
    return () => { clearTimeout(t); window.removeEventListener('mousedown', out); window.removeEventListener('keydown', esc, true); };
  }, [onClose, menu, sub]);
  if (!project) return null;

  const localIds = new Set(local.map((p) => p.id));
  const rows: Row[] = [
    ...local.map((p) => ({
      id: p.id, name: p.id === project.id ? project.name : p.name, updated: p.id === project.id ? Math.max(p.updatedAt, project.updatedAt) : p.updatedAt,
      detail: `${p.tracks.length} tracks · ${p.bpm} BPM`, state: (status[p.id]?.state ?? 'local') as BackupState, local: true,
    })),
    ...cloudList.filter((c) => !localIds.has(c.id)).map((c) => ({ id: c.id, name: c.name, updated: Date.parse(c.updated_at), detail: 'in your cloud backup', state: 'cloud-only' as const, local: false })),
  ].filter((r) => !isDemo(r.name)).sort((a, b) => b.updated - a.updated);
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
  const importRef = useRef<HTMLInputElement>(null);
  const open = (r: Row) => {
    onClose();
    if (r.id === project.id) return;
    if (r.local) void C.openProject(r.id); else void C.openCloudProject(r.id);
  };
  const saveAs = () => {
    const n = window.prompt('Save a copy of this song as…', C.isUntitled(project.name) ? '' : `${project.name} copy`);
    if (n?.trim()) void C.saveProjectAs(n);
  };
  const saveTpl = () => {
    const n = window.prompt('Save this song as a template called…', C.isUntitled(project.name) ? '' : project.name)?.trim();
    if (!n) return;
    const same = myTemplates().find((x) => x.name.toLowerCase() === n.slice(0, 40).toLowerCase());
    if (same && !window.confirm(`Replace your template “${same.name}” with this song?`)) return;
    void C.saveAsTemplate(n, same?.id);
  };
  const renameTpl = (id: string, old: string) => {
    const n = window.prompt('Rename this template', old)?.trim();
    if (n) void renameItem(id, n);
  };
  const deleteTpl = (id: string, name: string) => {
    if (window.confirm(`Delete your template “${name}”? Songs you started from it are not affected.`)) void deleteItem(id);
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
    if (window.confirm(`Delete the folder “${name}”?${n ? ` Its ${n} song${n > 1 ? 's' : ''} stay${n > 1 ? '' : 's'} in My Tunes — no song is deleted.` : ''}`)) void deleteItem(fid);
  };

  // desktop: drag a song onto a folder (or onto “All tunes” to take it out of its folder)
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
          {r.state === 'cloud-only' && (
            <button className="ghost songs-keep" disabled={keeping} title="Keep on this device: copy this song and its audio here, so it opens with no connection (it stays up to date when you're online)"
              aria-label={`Keep “${r.name}” on this device`} onClick={() => void keepSongsOffline([r.id])} data-testid={`keep-${r.name}`}>⤓</button>
          )}
          {where !== 'recent' && (
            <button className={`ghost songs-more ${menu === mkey ? 'on' : ''}`} title="Move to a folder" aria-label={`Move “${r.name}” to a folder`}
              onClick={() => setMenu(menu === mkey ? null : mkey)} data-testid={`songmenu-${r.name}`}>⋯</button>
          )}
        </div>
        {menu === mkey && (
          <div className="songs-menu" data-testid="songs-move-menu">
            <span className="faint small">Move “{r.name}” to</span>
            <button className={!fold ? 'on' : ''} onClick={() => void moveTo(r.id, null)} data-testid="move-none">♫ My Tunes (no folder){!fold ? ' ✓' : ''}</button>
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

  const MENU_W = 250, FLY_W = 400;
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - MENU_W - 8));
  const flyLeft = left + MENU_W + FLY_W + 8 > window.innerWidth; // no room on the right: open to the left

  const item = (label: React.ReactNode, onClick: () => void, testid: string, extra?: React.ReactNode, title?: string) => (
    <button className="sm-item" onClick={onClick} onMouseEnter={() => hoverTo(null)} data-testid={testid} title={title}>
      <span className="sm-label">{label}</span>{extra && <span className="faint small">{extra}</span>}
    </button>
  );
  const subItem = (key: 'tunes' | 'demos', icon: string, label: string, count: number, testid: string) => (
    <button className={`sm-item has-sub ${sub === key ? 'on' : ''}`} aria-haspopup="true" aria-expanded={sub === key} data-testid={testid}
      onMouseEnter={() => hoverTo(key)} onClick={() => { keepSub(); setSub(sub === key && !window.matchMedia('(hover: hover)').matches ? null : key); }}>
      <span className="sm-icon">{icon}</span><span className="sm-label">{label}</span><span className="faint small">{count}</span><span className="sm-arrow">▸</span>
    </button>
  );

  return (
    <div ref={ref} className={`songs ${sub ? 'has-sub' : ''}`} style={{ left, top: anchor.bottom + 4 }} data-testid="songs-panel" role="menu" aria-label="Song menu">
      <div className="sm-list">
        {subItem('tunes', '♫', 'My Tunes', rows.length, 'menu-mytunes')}
        {subItem('demos', '★', 'Demo songs', Object.keys(DEMOS).length, 'menu-demos')}
        <div className="sm-sep" />
        {item('+ New empty project', run(() => void C.newProject('empty')), 'songs-new')}
        {item('Save', run(() => void C.saveNowWithFeedback()), 'save-now', 'Ctrl+S')}
        {item('Save As…', run(saveAs), 'save-as', 'Ctrl+⇧+S')}
        {item('Rename…', run(rename), 'songs-rename')}
        {item('Save as template…', run(saveTpl), 'save-template', undefined, 'Keep this song, exactly as it is, as a starting point for new songs')}
        <div className="sm-sep" />
        <div className="sm-head faint small">Start from</div>
        {TEMPLATES.map((t) => item(<><span className="sm-icon">{t.icon}</span>{t.name}</>, run(() => void C.newProject('template', undefined, t.key)), `template-${t.key}`, undefined, t.blurb))}
        {mine.map((t) => (
          <div key={t.id} className="sm-mytpl" onMouseEnter={() => hoverTo(null)}>
            <button className="sm-item" onClick={run(() => void C.newFromMyTemplate(t.id))} data-testid={`mytemplate-${t.name}`} title="Your template: opens as a new song (the template stays as it is)">
              <span className="sm-label"><span className="sm-icon">◆</span>{t.name}</span><span className="faint small">mine</span>
            </button>
            <button className="ghost sm-tool" title="Rename" aria-label={`Rename template “${t.name}”`} data-testid={`mytemplate-rename-${t.name}`} onClick={() => renameTpl(t.id, t.name)}>✎</button>
            <button className="ghost sm-tool" title="Delete" aria-label={`Delete template “${t.name}”`} data-testid={`mytemplate-delete-${t.name}`} onClick={() => deleteTpl(t.id, t.name)}>✕</button>
          </div>
        ))}
        {item(<><span className="sm-icon">⇪</span>Import existing music…</>, () => importRef.current?.click(), 'template-import', undefined, 'Open audio or MIDI files as a new song')}
        <input ref={importRef} type="file" hidden multiple accept="audio/*,.mid,.midi,.wav,.mp3,.flac,.ogg,.m4a,.aif,.aiff" data-testid="template-import-file"
          onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (!files.length) return; onClose(); void (async () => { await C.newProject('empty', files[0].name.replace(/\.[^.]+$/, '')); await C.importFiles(files); })(); }} />
        <div className="sm-sep" />
        {item('Manage songs & backups…', run(() => ui.set({ dialog: 'projects' })), 'songs-manage')}
        {item('Download project backup (.zip)', run(() => void C.downloadBackup()), 'songs-download')}
        {item('Restore backup…', run(() => ui.set({ dialog: 'projects' })), 'songs-restore')}
        {item('Work offline & download sounds…', run(() => ui.set({ dialog: 'offline' })), 'songs-offline', undefined, 'Keep the studio and its recorded sounds on this device, to use with no connection')}
        {item('Keyboard shortcuts & help', run(() => ui.set({ dialog: 'help' })), 'songs-help')}
        {!user && item('Sign in to back up every song', run(() => ui.set({ dialog: 'account' })), 'songs-signin', undefined, 'Sign in to back up every song, sound and folder')}
      </div>

      {sub === 'tunes' && (
        <div className={`songs-fly ${flyLeft ? 'left' : ''}`} onMouseEnter={keepSub} data-testid="songs-flyout" role="group" aria-label="My Tunes">
          <div className="songs-head">
            <button className="ghost sm-back" onClick={() => setSub(null)} aria-label="Back to the menu">‹</button>
            <b>My Tunes</b><span className="faint small">{rows.length}</span>
            <span className="grow" />
            <button className="ghost small" onClick={() => void newFolder()} data-testid="songs-new-folder" title="Make a folder to sort your songs into">+ Folder</button>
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
                  {groupHead('mine', <b>All tunes</b>, rows.length, undefined, dropProps('mine', null))}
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
        </div>
      )}

      {sub === 'demos' && (
        <div className={`songs-fly demos ${flyLeft ? 'left' : ''}`} onMouseEnter={keepSub} data-testid="demos-flyout" role="group" aria-label="Demo songs">
          <div className="songs-head">
            <button className="ghost sm-back" onClick={() => setSub(null)} aria-label="Back to the menu">‹</button>
            <b>Demo songs</b><span className="faint small">opens as a new song</span>
          </div>
          <div className="songs-list">
            {Object.entries(DEMOS).map(([k, d]) => (
              <button key={k} className="songs-row" title={d.blurb} data-testid={`demo-${k}`} onClick={run(() => void C.newProject('demo', undefined, k))}>
                <span className="songs-icon">★</span>
                <span className="songs-name"><b>{k}</b><span className="faint small">{d.blurb}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
