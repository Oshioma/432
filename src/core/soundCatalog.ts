import { LIBRARIES } from './padSounds';
import { SYNTH_FAMILIES, SYNTH_LIBRARIES } from './synthSounds';

/** One built-in recording: where it is served from and the content id it is stored under once fetched. */
export interface SoundFile { id: string; file: string; name: string }
export interface SoundGroup { key: string; label: string; files: SoundFile[] }

/**
 * Every built-in recorded sound, grouped the way the app shows them: the four instrument libraries, then drums.
 * Modelled and synth sounds are made in code and need no download, so they are not listed.
 */
export function soundCatalog(): SoundGroup[] {
  const groups: SoundGroup[] = [];
  for (const f of SYNTH_FAMILIES) {
    const lib = SYNTH_LIBRARIES[f];
    const files = new Map<string, SoundFile>();
    for (const s of lib.sounds) for (const z of s.params.sample?.zones ?? []) if (z.file) files.set(z.assetId, { id: z.assetId, file: z.file, name: `${s.name} ${z.note}` });
    if (files.size) groups.push({ key: f, label: lib.label, files: [...files.values()] });
  }
  const drums = new Map<string, SoundFile>();
  for (const lib of Object.values(LIBRARIES)) for (const s of lib.sounds) if (s.file && s.pad?.assetId) drums.set(s.pad.assetId, { id: s.pad.assetId, file: s.file, name: s.name });
  if (drums.size) groups.push({ key: 'drums', label: 'Drums', files: [...drums.values()] });
  return groups;
}

/** The asset ids a sound needs before it can play (none for modelled sounds). */
export const synthSoundAssets = (params: { sample?: { zones: { assetId: string; file?: string }[] } }) => (params.sample?.zones ?? []).filter((z) => z.file).map((z) => z.assetId);
