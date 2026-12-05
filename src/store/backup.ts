import { migrateProject } from '../core/migrate';
import { strToU8, strFromU8, unzip, zip } from 'fflate';
import type { AssetMeta, Project } from '../core/types';
import { idb, referencedAssets } from './db';
import { sha256Hex } from '../lib/hash';
import { extForMime } from '../audio/assets';
import { uuid } from '../core/ids';

/** Downloadable project backup (.432studio.zip): arrangement, tuning, mixer, edits + original audio bytes. */
export const BACKUP_FORMAT = '432studio-backup';

interface Manifest {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: string;
  app: '432 Studio';
  tuning: { a4: 432; temperament: '12-TET' };
  project: Project;
  assets: (AssetMeta & { file: string })[];
}

export async function createBackup(p: Project): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  const assets: Manifest['assets'] = [];
  for (const id of referencedAssets(p)) {
    const a = await idb.getAsset(id);
    if (!a) throw new Error(`Audio file ${id.slice(0, 8)} is missing on this device; cannot build a complete backup.`);
    const file = `audio/${id}.${extForMime(a.mime, a.name)}`;
    files[file] = new Uint8Array(await a.blob.arrayBuffer());
    const { blob: _b, ...meta } = a;
    assets.push({ ...meta, file });
  }
  const manifest: Manifest = {
    format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), app: '432 Studio',
    tuning: { a4: 432, temperament: '12-TET' }, project: p, assets,
  };
  files['project.json'] = strToU8(JSON.stringify(manifest, null, 1));
  const out = await new Promise<Uint8Array>((res, rej) => zip(files, { level: 0 }, (e, d) => (e ? rej(e) : res(d))));
  return new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

export interface RestoreResult { project: Project; assetCount: number; warnings: string[] }

/** Parse and verify a backup. Assets are checked against their SHA-256 ids and stored locally. */
export async function readBackup(file: Blob, opts: { asCopy: boolean }): Promise<RestoreResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = await new Promise<Record<string, Uint8Array>>((res, rej) => unzip(bytes, (e, d) => (e ? rej(new Error('Not a valid 432 Studio backup (zip could not be read).')) : res(d))));
  const mf = entries['project.json'];
  if (!mf) throw new Error('Not a 432 Studio backup: project.json is missing.');
  const m = JSON.parse(strFromU8(mf)) as Manifest;
  if (m.format !== BACKUP_FORMAT || !m.project) throw new Error('Unrecognised backup format.');
  const warnings: string[] = [];
  for (const a of m.assets) {
    const data = entries[a.file];
    if (!data) { warnings.push(`Missing audio file ${a.name}`); continue; }
    const id = await sha256Hex(data.slice().buffer as ArrayBuffer);
    if (id !== a.id) warnings.push(`Audio “${a.name}” failed its integrity check and was imported anyway.`);
    if (!(await idb.hasAsset(a.id))) {
      const { file: _f, ...meta } = a;
      await idb.putAsset({ ...meta, blob: new Blob([data as Uint8Array<ArrayBuffer>], { type: a.mime }) });
    }
  }
  const project: Project = migrateProject({ ...m.project, tuning: { a4: 432, temperament: '12-TET' } });
  if (opts.asCopy) { project.id = uuid(); project.name = `${project.name} (restored)`; }
  project.updatedAt = Date.now();
  return { project, assetCount: m.assets.length, warnings };
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export const safeName = (s: string) => s.replace(/[^\w\-. ]+/g, '').trim().replace(/\s+/g, '-') || 'project';
