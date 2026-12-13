import React, { useEffect } from 'react';
import { Dialog } from './common';
import { ui } from '../store/ui';
import { useStore } from '../lib/createStore';
import { syncStore } from '../cloud/sync';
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
        <p className="small faint">
          Stored in this browser on this device{off.persisted ? ', which has agreed to keep it' : ''}. Installing the studio as an app
          (your browser’s Install or Add to Home Screen) keeps it most reliably.
        </p>
      </div>
    </Dialog>
  );
}
