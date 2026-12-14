import { getEngine } from '../audio/engine';
import React, { useEffect, useState } from 'react';
import { useStore } from '../lib/createStore';
import { projectStore, commit } from '../store/projectStore';
import { ui, toast, openProjects } from '../store/ui';
import { idb, type SyncMeta } from '../store/db';
import { projectStatusSummary } from '../core/tuningStatus';
import { TuningCheck } from './ExportDialog';
import { CENTS_440_TO_432 } from '../core/tuning';
import type { Project } from '../core/types';
import * as C from '../app/controller';
import {
  syncStore, STATE_LABEL, enableBackup, refreshCloudList, signInWithEmail, signOut, resolveConflict, retry,
  localProjectsNotBackedUp, deleteCloudCopy,
} from '../cloud/sync';
import { cloudConfigured, isPreviewDeploy } from '../cloud/supabase';
import { cloudRevisions, type RevisionManifest } from '../cloud/sync';
import { useDraft } from '../lib/draft';
import { Dialog, FilePick, StatusChip, fmtCents } from './common';

const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
function KeyReference() {
  const p = useStore(projectStore, (s) => s.project)!;
  const key = p.key ?? { tonic: 9, mode: 'minor' as const };
  const tonic = 60 + key.tonic;
  const third = tonic + (key.mode === 'major' ? 4 : 3);
  const hz = (n: number) => (432 * Math.pow(2, (n - 69) / 12)).toFixed(2);
  return (
    <div className="box">
      <h4>Key & reference</h4>
      <div className="row small" style={{ flexWrap: 'wrap' }}>
        <label className="row">Key
          <select value={key.tonic} data-testid="key-tonic" onChange={(e) => commit((d) => { d.key = { ...key, tonic: parseInt(e.target.value) }; })}>
            {NOTE_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
          <select value={key.mode} onChange={(e) => commit((d) => { d.key = { ...key, mode: e.target.value as 'major' | 'minor' }; })}>
            <option value="major">major</option><option value="minor">minor</option>
          </select>
        </label>
        <button data-testid="ref-tonic" onClick={() => void getEngine().playReference([tonic])}>▶ {NOTE_NAMES[key.tonic]}4 · {hz(tonic)} Hz</button>
        <button onClick={() => void getEngine().playReference([tonic, third, tonic + 7])}>▶ {NOTE_NAMES[key.tonic]} {key.mode} chord</button>
        <button onClick={() => void getEngine().playReference([69])}>▶ A4 · 432.00 Hz</button>
      </div>
      <span className="small faint">Tune instruments and voices to these references before recording; the live tuner (Tuner tab) reads against the same 432 grid.</span>
    </div>
  );
}

function RevisionHistory({ id }: { id: string }) {
  const [rows, setRows] = useState<RevisionManifest[] | null>(null);
  if (!rows) return <div><a href="#" className="small" data-testid={`history-${id}`} onClick={async (e) => { e.preventDefault(); try { setRows(await cloudRevisions(id, 8)); } catch (x) { toast((x as Error).message, 'error'); } }}>History</a></div>;
  return (
    <div className="small faint" data-testid={`history-rows-${id}`}>
      {rows.length ? rows.map((r) => <div key={r.revision}>rev {r.revision} · {new Date(r.created_at).toLocaleString()} · {r.asset_ids.length} audio file{r.asset_ids.length === 1 ? '' : 's'} in cloud · {r.clip_count} clips</div>) : 'No cloud revisions yet'}
    </div>
  );
}

export function TuningDialog() {
  const p = useStore(projectStore, (s) => s.project)!;
  const [check, setCheck] = useState<{ exportHz: number; playbackHz: number } | null>(null);
  const [running, setRunning] = useState(false);
  const rows = projectStatusSummary(p);
  return (
    <Dialog title="Tuning · A4 = 432 Hz" onClose={() => ui.set({ dialog: null })} wide>
      <div className="small dim">
        Reference fixed at <b>A4 = 432 Hz</b>, 12-tone equal temperament: f(n) = 432 × 2<sup>(n − 69)/12</sup>. MIDI notes stay standard note numbers;
        the tuning is applied when sound is generated. 440 → 432 conversion = {fmtCents(CENTS_440_TO_432)}.
      </div>
      <TuningCheck context="song" />
      <KeyReference />
      <table>
        <thead><tr><th>Track</th><th>Status</th><th>Details</th></tr></thead>
        <tbody>
          {rows.map(({ track, status, clips }) => (
            <React.Fragment key={track.id}>
              <tr>
                <td><span style={{ color: track.color }}>■</span> <b>{track.name}</b><div className="small faint">{track.kind}</div></td>
                <td>{track.kind !== 'audio' ? <StatusChip s={status} /> : <span className="faint small">per clip ↓</span>}</td>
                <td className="small dim">{status.detail}</td>
              </tr>
              {clips.map(({ clip, status: cs }) => (
                <tr key={clip.id}>
                  <td style={{ paddingLeft: 22 }} className="small">↳ {clip.name}{clip.recorded ? ' (take)' : ''}</td>
                  <td><StatusChip s={cs} /></td>
                  <td className="small dim">{cs.detail} <a href="#" onClick={(e) => { e.preventDefault(); ui.set({ selectedClipIds: [clip.id], selectedTrackId: clip.trackId, editorTab: 'clip', dialog: null }); }}>Edit</a></td>
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      <div className="box">
        <h4>Reference check</h4>
        <span className="small dim">Plays and renders MIDI note 69 on a pure sine voice and measures the result.</span>
        <div className="row">
          <button disabled={running} onClick={async () => { setRunning(true); try { setCheck(await C.verifyReference()); } finally { setRunning(false); } }} data-testid="verify-ref">{running ? 'Measuring…' : 'Verify note 69 = 432 Hz'}</button>
          {check && <span className="mono small" data-testid="verify-result">Playback: {check.playbackHz.toFixed(2)} Hz · Export: {check.exportHz.toFixed(2)} Hz {Math.abs(check.playbackHz - 432) < 1 && Math.abs(check.exportHz - 432) < 0.5 ? '✓' : '⚠'}</span>}
        </div>
      </div>
    </Dialog>
  );
}

const EMAIL_KEY = '432.rememberedEmail';
function rememberedEmail(): string { try { return localStorage.getItem(EMAIL_KEY) ?? ''; } catch { return ''; } }
function rememberEmail(e: string) { try { if (e) localStorage.setItem(EMAIL_KEY, e); } catch { /* private mode */ } }
function forgetEmail() { try { localStorage.removeItem(EMAIL_KEY); } catch { /* */ } }

export function AccountDialog() {
  const user = useStore(syncStore, (s) => s.user);
  const [email, setEmail, clearEmail] = useDraft('signin-email');
  // the sign-in email is remembered on this device (never a password: sign-in is by emailed link) — kept after
  // signing out so signing back in is one click; “Forget” removes it
  const [remembered, setRemembered] = useState(rememberedEmail);
  useEffect(() => { if (!email && remembered) setEmail(remembered); }, []);
  useEffect(() => { if (user?.email) { rememberEmail(user.email); setRemembered(user.email); } }, [user?.email]);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locals, setLocals] = useState<Project[]>([]);
  useEffect(() => { if (user) void localProjectsNotBackedUp().then(setLocals); }, [user]);
  return (
    <Dialog title={user ? 'Cloud backup' : 'Sign in for cloud backup'} onClose={() => ui.set({ dialog: null })}>
      {!cloudConfigured && <div className="toast error">{isPreviewDeploy ? 'This is a preview deployment: it is isolated from production accounts and data, so cloud backup is off here.' : "Cloud backup isn't configured for this deployment."} Everything still saves on this device.</div>}
      {!user ? (
        <>
          <p className="dim small">You don't need an account — your work is saved on this device as you go. Sign in with your email and every song, sound, kit and pattern on this device backs up automatically, and opens on your other devices. We'll send you a sign-in link.</p>
          <form className="row" onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try { await signInWithEmail(email.trim()); rememberEmail(email.trim()); setRemembered(email.trim()); clearEmail(); setEmail(email.trim()); setSent(true); }
            catch (err) { toast((err as Error).message, 'error', 8000); }
            finally { setBusy(false); }
          }}>
            <input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} style={{ flex: 1 }} autoComplete="email" data-testid="email" />
            <button className="primary" disabled={busy || !cloudConfigured}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button>
          </form>
          {remembered && email.trim() === remembered && (
            <span className="small faint" data-testid="email-remembered">Remembered on this device · <a href="#" onClick={(e) => { e.preventDefault(); forgetEmail(); setRemembered(''); setEmail(''); }} data-testid="email-forget">Forget</a></span>
          )}
          {sent && <div className="toast ok">Check your inbox and open the link in this browser. You can keep working meanwhile.</div>}
        </>
      ) : (
        <>
          <div className="row"><span>Signed in as <b>{user.email}</b></span><div className="grow" /><button onClick={() => { void signOut(); ui.set({ dialog: null }); toast('Signed out. Projects stay saved on this device.'); }}>Sign out</button></div>
          {locals.length > 0 ? (
            <div className="box">
              <h4>Back up projects from this device</h4>
              {locals.map((p) => <div key={p.id} className="row small"><span className="grow">{p.name}</span><button onClick={async () => { await enableBackup([p.id]); setLocals(await localProjectsNotBackedUp()); }}>Back up</button></div>)}
              <button className="primary" onClick={async () => { await enableBackup(locals.map((p) => p.id)); setLocals([]); toast('Backing up your projects…', 'ok'); }} data-testid="backup-all">Back up all {locals.length}</button>
            </div>
          ) : <span className="small dim">Every song on this device backs up automatically, and so do your sounds, kits and patterns.</span>}
          <button onClick={openProjects}>Open projects…</button>
        </>
      )}
    </Dialog>
  );
}

/** Your projects: new, open, delete, restore, cloud backups. Shown in the Library (Projects section). */
export function ProjectsPanel({ onDone }: { onDone: () => void }) {
  const current = useStore(projectStore, (s) => s.project?.id);
  const { user, cloudList, status } = useStore(syncStore, (s) => ({ user: s.user, cloudList: s.cloudList, status: s.status }));
  const [list, setList] = useState<(Project & { meta: SyncMeta })[]>([]);
  const [name, setName, clearName] = useDraft('new-project-name');
  const reload = async () => {
    const ps = await idb.listProjects();
    setList((await Promise.all(ps.map(async (p) => ({ ...p, meta: await idb.getSync(p.id) })))).sort((a, b) => b.updatedAt - a.updatedAt));
  };
  useEffect(() => { void reload(); if (user) void refreshCloudList().catch((e) => toast(e.message, 'error')); }, [user]);
  const close = onDone;
  const localIds = new Set(list.map((p) => p.id));
  const cloudOnly = cloudList.filter((c) => !localIds.has(c.id));
  return (
    <div className="projects-panel" data-testid="projects-panel">
      <form className="row" onSubmit={(e) => { e.preventDefault(); void C.newProject('empty', name.trim() || undefined); clearName(); close(); }}>
        <input type="text" placeholder="New song name" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
        <button className="primary" type="submit">New empty project</button>
        <button type="button" onClick={() => { void C.newProject('demo'); close(); }} data-testid="new-demo">New demo project</button>
        <FilePick accept=".zip,application/zip" onFiles={(f) => { void C.restoreBackup(f[0]); close(); }}>Restore backup…</FilePick>
      </form>
      <table>
        <thead><tr><th>On this device</th><th>Updated</th><th>Backup</th><th /></tr></thead>
        <tbody>
          {list.map((p) => {
            const st = status[p.id]?.state ?? 'local';
            return (
              <tr key={p.id}>
                <td><b>{p.name}</b>{p.id === current && <span className="faint small"> · open</span>}<div className="small faint">{p.tracks.length} tracks · {p.clips.length} clips · {p.bpm} BPM</div></td>
                <td className="small dim">{new Date(p.updatedAt).toLocaleString()}</td>
                <td className="small">
                  {STATE_LABEL[st]}
                  {user && !p.meta.cloudOwner && <> · <a href="#" onClick={async (e) => { e.preventDefault(); await enableBackup([p.id]); void reload(); }}>Back up</a></>}
                  {st === 'failed' && <> · <a href="#" onClick={(e) => { e.preventDefault(); void retry(p.id); }}>Retry</a></>}
                  {st === 'other-account' && <div className="faint">belongs to another account</div>}
                  {p.meta.cloudOwner && user && p.meta.cloudOwner === user.id && <RevisionHistory id={p.id} />}
                </td>
                <td><div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button onClick={() => { void C.openProject(p.id); close(); }} disabled={p.id === current}>Open</button>
                  <button className="danger" onClick={async () => {
                    if (!window.confirm(`Delete “${p.name}” from this device?${p.meta.cloudOwner ? ' Its cloud backup is kept.' : ' It has no cloud backup.'}`)) return;
                    await C.deleteLocalProject(p.id); void reload();
                  }}>Delete</button>
                </div></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {user && (
        <table>
          <thead><tr><th>In your cloud backup, not on this device</th><th>Updated</th><th /></tr></thead>
          <tbody>
            {cloudOnly.length === 0 && <tr><td className="small faint" colSpan={3}>Nothing else — every backed-up project is on this device.</td></tr>}
            {cloudOnly.map((c) => (
              <tr key={c.id}>
                <td><b>{c.name}</b><div className="small faint">revision {c.revision}</div></td>
                <td className="small dim">{new Date(c.updated_at).toLocaleString()}</td>
                <td><div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button className="primary" onClick={() => { void C.openCloudProject(c.id); close(); }} data-testid={`cloud-open-${c.name}`}>Open on this device</button>
                  <button className="danger" onClick={async () => { if (window.confirm(`Delete the cloud backup of “${c.name}”? It is purged after 30 days.`)) { await deleteCloudCopy(c.id); void refreshCloudList(); } }}>Delete</button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!user && <span className="small dim">Sign in to back up and see projects from your other devices. <a href="#" onClick={(e) => { e.preventDefault(); ui.set({ dialog: 'account' }); }}>Sign in</a></span>}
    </div>
  );
}

export function ProjectsDialog() {
  const close = () => ui.set({ dialog: null });
  return <Dialog title="Projects" onClose={close} wide><ProjectsPanel onDone={close} /></Dialog>;
}

export function ConflictDialog() {
  const p = useStore(projectStore, (s) => s.project)!;
  const [meta, setMeta] = useState<SyncMeta | null | undefined>(undefined);
  useEffect(() => { void idb.getSync(p.id).then(setMeta); }, [p.id]);
  const close = () => ui.set({ dialog: null });
  if (meta === undefined) return null;
  if (!meta?.conflict) return <Dialog title="No conflict" onClose={close}><span>This project has no pending conflict.</span></Dialog>;
  const cl = meta.conflict.data;
  const choose = async (c: 'this-device' | 'cloud' | 'both') => {
    try { await resolveConflict(p.id, c); close(); toast('Conflict resolved', 'ok'); }
    catch (e) { toast(`Could not resolve: ${(e as Error).message}`, 'error', 9000); }
  };
  return (
    <Dialog title="This project changed on two devices" onClose={close}>
      <span className="dim small">Both versions are preserved until you choose. Nothing is lost if you keep both.</span>
      <table>
        <thead><tr><th /><th>This device</th><th>Cloud (other device)</th></tr></thead>
        <tbody>
          <tr><td>Name</td><td>{p.name}</td><td>{cl.name}</td></tr>
          <tr><td>Last edited</td><td>{new Date(p.updatedAt).toLocaleString()}</td><td>{new Date(meta.conflict.updatedAt).toLocaleString()}</td></tr>
          <tr><td>Contents</td><td>{p.tracks.length} tracks · {p.clips.length} clips · {p.bpm} BPM</td><td>{cl.tracks.length} tracks · {cl.clips.length} clips · {cl.bpm} BPM</td></tr>
        </tbody>
      </table>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="primary" onClick={() => void choose('both')}>Keep both (save this device's as a copy)</button>
        <button onClick={() => void choose('this-device')}>Keep this device's version</button>
        <button onClick={() => void choose('cloud')}>Keep the cloud version</button>
      </div>
    </Dialog>
  );
}

/** Every shortcut in one list: the Help dialog searches it (by key or by what it does). */
export const SHORTCUTS: { keys: string; does: string; group: string }[] = [
  { group: 'Transport', keys: 'Space', does: 'Play / pause from the playhead' },
  { group: 'Transport', keys: 'R', does: 'Record onto armed tracks (a Voice track from + Add track comes armed)' },
  { group: 'Transport', keys: 'Home · Enter', does: 'Go to the start' },
  { group: 'Transport', keys: 'End', does: 'Go to the end of the song' },
  { group: 'Transport', keys: '← →  (⇧ ← →)', does: 'Move the playhead by a bar (by a beat)' },
  { group: 'Transport', keys: 'L', does: 'Loop on / off (when the computer keyboard piano is off)' },
  { group: 'Transport', keys: 'M', does: 'Metronome on / off' },
  { group: 'Editing', keys: 'Ctrl/⌘ Z · Ctrl/⌘ ⇧ Z (or Ctrl Y)', does: 'Undo · redo' },
  { group: 'Editing', keys: 'Delete · Backspace', does: 'Delete the selected notes or clips' },
  { group: 'Editing', keys: 'Ctrl/⌘ D', does: 'Duplicate the selected clips' },
  { group: 'Editing', keys: 'Ctrl/⌘ C · Ctrl/⌘ V', does: 'Copy selected clips · paste right after them (press again for more copies)' },
  { group: 'Editing', keys: 'Ctrl/⌘ E', does: 'Split the selected clips at the playhead' },
  { group: 'Editing', keys: 'Q', does: 'Quantise the selected notes (or the whole selected MIDI clip) to 1/16' },
  { group: 'Editing', keys: 'Shift-click · drag on empty space', does: 'Select several clips' },
  { group: 'Editing', keys: 'Alt-drag', does: 'Copy clips or notes while dragging' },
  { group: 'Editing', keys: 'Drag a clip edge', does: 'Trim the clip' },
  { group: 'Editing', keys: 'Double-click a lane', does: 'New MIDI clip or beat' },
  { group: 'Editing', keys: 'Double-click a clip', does: 'Loop it and open its editor' },
  { group: 'Editing', keys: 'Double-click a name', does: 'Rename a track' },
  { group: 'Editing', keys: 'Right-click', does: 'Menu for a clip, a track or an empty spot (duplicate, split, convert to 432, delete…)' },
  { group: 'Editing', keys: 'Esc', does: 'Close a menu · leave Focus · clear the selection' },
  { group: 'View', keys: '\\', does: 'Hide / show the editor (or double-click the divider)' },
  { group: 'View', keys: '⇧ M', does: 'Show / hide the mixer' },
  { group: 'View', keys: '⇧ Z', does: 'Zoom to fit: the selected clips, or the whole song' },
  { group: 'View', keys: 'Ctrl/⌘ + scroll · pinch', does: 'Zoom the timeline around the pointer' },
  { group: 'View', keys: '⇧ F', does: 'Follow playback on / off' },
  { group: 'Playing notes', keys: 'A W S E D F T G Y H U J K O L P ;', does: 'Play notes on the selected instrument (when ⌨ is on)' },
  { group: 'Playing notes', keys: 'Z · X', does: 'Octave down · up' },
  { group: 'Playing notes', keys: 'C · V', does: 'Softer · louder' },
  { group: 'Song', keys: 'Ctrl/⌘ S', does: 'Save now (projects also save automatically)' },
  { group: 'Song', keys: 'Ctrl/⌘ ⇧ S', does: 'Save As… (keep working on a copy)' },
  { group: 'Song', keys: 'Ctrl/⌘ ⇧ E', does: 'Export dialog (mix WAV, stems, MIDI)' },
  { group: 'Help', keys: '?', does: 'This list' },
];

export function HelpDialog() {
  const [q, setQ] = React.useState('');
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = SHORTCUTS.filter((x) => terms.every((t) => `${x.keys} ${x.does} ${x.group}`.toLowerCase().includes(t)));
  const groups = [...new Set(list.map((x) => x.group))];
  return (
    <Dialog title="Shortcuts & help" onClose={() => ui.set({ dialog: null })}>
      <input type="search" autoFocus placeholder="Search shortcuts — e.g. loop, split, undo, record" value={q} onChange={(e) => setQ(e.target.value)}
        data-testid="shortcut-search" aria-label="Search shortcuts" style={{ width: '100%', marginBottom: 8 }}
        onKeyDown={(e) => { if (e.key === 'Escape') ui.set({ dialog: null }); e.stopPropagation(); }} />
      <div style={{ maxHeight: '55vh', overflow: 'auto' }} data-testid="shortcut-list">
        {groups.map((g) => (
          <React.Fragment key={g}>
            <div className="small faint" style={{ margin: '8px 0 2px', textTransform: 'uppercase', letterSpacing: '.6px' }}>{g}</div>
            <table><tbody>
              {list.filter((x) => x.group === g).map((x) => <tr key={x.keys + x.does}><td style={{ whiteSpace: 'nowrap', paddingRight: 12 }}><kbd>{x.keys}</kbd></td><td>{x.does}</td></tr>)}
            </tbody></table>
          </React.Fragment>
        ))}
        {!list.length && <p className="small dim">No shortcut matches “{q}”.</p>}
      </div>
      <span className="small dim">Projects save to this browser automatically. “Download project backup” (song menu) keeps an editable copy with all its audio; Export WAV is the finished mix only.</span>
    </Dialog>
  );
}

export function SectionsDialog() {
  const p = useStore(projectStore, (s) => s.project);
  const close = () => ui.set({ dialog: null });
  if (!p) return null;
  const secs = [...(p.sections ?? [])].sort((a, b) => a.start - b.start);
  const bar = p.beatsPerBar;
  return (
    <Dialog title="Song sections" onClose={close}>
      <p className="small dim">Sections are named parts of the timeline. Duplicating, moving or deleting a section edits everything under it — clips (split at the section edges), takes, slices and automation all move together.</p>
      <table className="small" style={{ width: '100%' }} data-testid="sections-table">
        <thead><tr><th>Name</th><th>Start (bar)</th><th>Length (bars)</th><th /></tr></thead>
        <tbody>
          {secs.map((s, i) => (
            <tr key={s.id}>
              <td><input type="text" value={s.name} onChange={(e) => C.updateSection(s.id, { name: e.target.value.slice(0, 40) }, `secname:${s.id}`)} style={{ borderLeft: `4px solid ${s.color}` }} /></td>
              <td className="mono">{s.start / bar + 1}</td>
              <td><input type="number" min={0.25} step={1} value={s.length / bar} style={{ width: 60 }} onChange={(e) => { const v = parseFloat(e.target.value); if (v > 0) C.updateSection(s.id, { length: v * bar }, `seclen:${s.id}`); }} /></td>
              <td className="row gap">
                <button disabled={i === 0} onClick={() => C.sectionAction(s.id, 'up')} title="Move earlier">▲</button>
                <button disabled={i === secs.length - 1} onClick={() => C.sectionAction(s.id, 'down')} title="Move later">▼</button>
                <button onClick={() => C.sectionAction(s.id, 'duplicate')}>Duplicate</button>
                <button onClick={() => C.sectionAction(s.id, 'loop')}>Loop</button>
                <button onClick={() => { if (window.confirm(`Delete “${s.name}” and its contents?`)) C.sectionAction(s.id, 'delete'); }}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row gap" style={{ marginTop: 8 }}>
        <button onClick={() => C.createSection()} title="From the loop region, or 8 bars at the playhead">+ Add section</button>
      </div>
    </Dialog>
  );
}
