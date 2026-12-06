/** Plain-language messages for the browser errors users actually hit. */
export const AUDIO_EXTS = ['wav', 'wave', 'mp3', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'mp4', 'aif', 'aiff', 'webm', 'caf'];
export const ACCEPTED_IMPORTS = [...AUDIO_EXTS, 'mid', 'midi', 'zip', '432studio'];

export function extOf(name: string) { const m = /\.([^.]+)$/.exec(name.toLowerCase()); return m ? m[1] : ''; }

export function unsupportedFileMessage(name: string): string | null {
  const ext = extOf(name);
  if (ACCEPTED_IMPORTS.includes(ext)) return null;
  return `“${name}” is not a supported file${ext ? ` (.${ext})` : ''}. Import audio (WAV, MP3, OGG, FLAC, M4A/AAC, AIFF), MIDI (.mid) or a project backup / sample pack (.zip).`;
}

export function describeError(e: unknown, context: 'save' | 'decode' | 'mic' | 'midi' | 'general' = 'general', name?: string): string {
  const err = e as { name?: string; message?: string };
  const n = err?.name ?? '';
  if (n === 'QuotaExceededError' || /quota/i.test(err?.message ?? ''))
    return 'Browser storage is full, so the latest change could not be saved on this device. Delete old projects (Projects…) or free disk space, then keep working — 432 Studio will retry. Download a backup to be safe.';
  if (context === 'decode' || n === 'EncodingError')
    return `${name ? `“${name}”` : 'This file'} could not be decoded — it may be corrupt, empty, or use a codec this browser cannot play. Try WAV or MP3.`;
  if (n === 'NotAllowedError' || n === 'SecurityError')
    return context === 'midi' ? 'MIDI access was blocked. Allow MIDI devices for this site in the browser’s site settings.' : 'Permission was denied. Allow it in the browser’s site settings (the icon left of the address bar) and try again.';
  if (n === 'NotFoundError') return context === 'mic' ? 'No microphone or audio input was found. Connect one and choose it in Record settings.' : 'The requested item was not found.';
  if (n === 'NotReadableError') return 'The device is busy or was disconnected (another app may be using it).';
  return err?.message || String(e);
}
