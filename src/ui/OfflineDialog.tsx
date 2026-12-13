import React, { useEffect, useState } from 'react';
import { Dialog } from './common';
import { ui } from '../store/ui';
import { useStore } from '../lib/createStore';
import { syncStore, keepState, keepSongsOffline, refreshCloudList, songsKept } from '../cloud/sync';
import { idb } from '../store/db';
import { offlineState } from '../app/offline';
import { downloads, groups, filesOf, bytesOf, downloadSounds, cancelDownload, refreshDownloads, mb } from '../app/soundDownload';

/**
 * Work offline: what already works with no connection, and downloading the built-in recordings ahead of time
 * (per library, or all), with the size shown first and a progress bar.
 */
export function OfflineDialog() {
  const d = useStore(downloads, (x) => x);
  const online = useStore(syncStore, (x) => x.online);
  const off = useStore(offlineState, (x) => x);
  useEffect(() => { void refreshDownloads(); }, []);
  // songs: the ones only in your account (not on this device yet)
  const { user, cloudList } = useStore(syncStore, (x) => ({ user: x.user, cloudList: x.cloudList }));
  const k = useStore(keepState, (x) => x);
  const [localIds, setLocalIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    const load = () => void idb.listProjects().then((ps) => setLocalIds(new Set(ps.map((p) => p.id))));
    load();
    if (user && online) void refreshCloudList().catch(() => {});
    songsKept.addEventListener('change', load);
    return () => songsKept.removeEventListener('change', load);
  }, [user, online]);
  const cloudOnly = localIds ? cloudList.filter((c) => !localIds.has(c.id)) : [];
  const all = groups().map((g) => g.key);
  const allFiles = filesOf(all);
  const haveAll = allFiles.filter((f) => d.have.has(f.id)).length;
  const missingBytes = bytesOf(allFiles.filter((f) => !d.have.has(f.id)), d.sizes);
  const pct = d.total ? Math.round((d.done / d.total) * 100) : 0;
  const close = () => ui.set({ dialog: null });
  return (
    <Dialog title="Work offline" onClose={close}>
      <div className="offline" data-testid="offline-dialog">
        <p className="small">
          {off.ready ? '✓ The studio itself is kept on this device: it opens with no connection. ' : 'The studio is being kept on this device so it opens with no connection. '}
          Your songs always save here first; backups to your account wait until you are online. Synth and modelled sounds need nothing.
          Recorded sounds download the first time you use them — or all at once below.
        </p>
        <h4 className="offline-h">Sounds</h4>
        <table className="offline-table" data-testid="offline-groups">
          <tbody>
            {groups().map((g) => {
              const files = filesOf([g.key]);
              const have = files.filter((f) => d.have.has(f.id)).length;
              const left = bytesOf(files.filter((f) => !d.have.has(f.id)), d.sizes);
              const full = have === files.length;
              return (
                <tr key={g.key} data-testid={`offline-group-${g.key}`}>
                  <td><b>{g.label}</b></td>
                  <td className="faint small">{have} of {files.length} recordings</td>
                  <td className="small">{full ? <span className="ok-text">✓ ready offline</span> : d.sizes ? mb(left) : ''}</td>
                  <td>{!full && <button className="ghost" disabled={!!d.running || !online} data-testid={`offline-download-${g.key}`} onClick={() => void downloadSounds([g.key])}>Download</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {d.running ? (
          <div className="offline-progress" data-testid="offline-progress">
            <div className="bar"><div style={{ width: `${pct}%` }} /></div>
            <span className="small">{d.done} of {d.total} · {mb(d.bytesDone)} of {mb(d.bytesTotal)}</span>
            <button className="ghost" data-testid="offline-cancel" onClick={cancelDownload}>Stop</button>
          </div>
        ) : (
          <div className="row">
            {haveAll < allFiles.length
              ? <button className="primary" disabled={!online} data-testid="offline-download-all" onClick={() => void downloadSounds(all)}>
                  Download all sounds{d.sizes ? ` (${mb(missingBytes)})` : ''}</button>
              : <span className="ok-text" data-testid="offline-all-ready">✓ Every sound is ready offline</span>}
            {!online && <span className="small faint">You are offline — connect to download sounds.</span>}
          </div>
        )}
        {d.finished && !d.running && !d.error && <p className="small ok-text" data-testid="offline-finished">Done — these sounds now play with no connection.</p>}
        {d.error && <p className="small" style={{ color: '#ffb4a8' }} data-testid="offline-error">{d.error}</p>}
        <h4 className="offline-h">Songs</h4>
        <div className="offline-songs" data-testid="offline-songs">
          {!user ? (
            <p className="small">Every song you make is kept on this device. Sign in to also copy songs from your account here.</p>
          ) : k.running ? (
            <div className="offline-progress" data-testid="offline-songs-progress">
              <div className="bar"><div style={{ width: `${k.total ? Math.round((k.done / k.total) * 100) : 0}%` }} /></div>
              <span className="small">Copying song {Math.min(k.done + 1, k.total)} of {k.total}…</span>
            </div>
          ) : cloudOnly.length ? (
            <div className="row">
              <span className="small">{cloudOnly.length} song{cloudOnly.length === 1 ? ' is' : 's are'} only in your account, not on this device yet.</span>
              <button className="primary" disabled={!online} data-testid="offline-keep-songs" onClick={() => void keepSongsOffline(cloudOnly.map((c) => c.id))}>
                Keep {cloudOnly.length === 1 ? 'it' : `all ${cloudOnly.length}`} on this device</button>
            </div>
          ) : (
            <p className="small ok-text" data-testid="offline-songs-ready">✓ All your songs are on this device — they stay up to date whenever you're online.</p>
          )}
          {k.error && <p className="small" style={{ color: '#ffb4a8' }} data-testid="offline-songs-error">{k.error}</p>}
          {user && cloudOnly.length > 0 && !k.running && <p className="small faint">Or pick single songs with ⤓ in My Tunes.</p>}
        </div>
        <p className="small faint">
          Stored in this browser on this device{off.persisted ? ', which has agreed to keep it' : ''}. Installing the studio as an app
          (your browser’s Install or Add to Home Screen) keeps it most reliably.
        </p>
      </div>
    </Dialog>
  );
}
