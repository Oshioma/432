/** RIFF LIST/INFO chunk (title, comment, software): carries "A4 = 432 Hz" in exported files. */
function infoChunk(info: Record<string, string>): Uint8Array {
  const parts: number[] = [];
  const enc = new TextEncoder();
  for (const [k, val] of Object.entries(info)) {
    if (!/^[A-Z]{4}$/.test(k) || !val) continue;
    const b = Array.from(enc.encode(val)); b.push(0); // size counts the NUL terminator …
    const n = b.length;
    if (n & 1) b.push(0); // … but not the pad byte
    parts.push(...Array.from(k, (c) => c.charCodeAt(0)), n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255, ...b);
  }
  if (!parts.length) return new Uint8Array(0);
  const body = [...Array.from('INFO', (c) => c.charCodeAt(0)), ...parts];
  const L = body.length;
  return new Uint8Array([...Array.from('LIST', (c) => c.charCodeAt(0)), L & 255, (L >> 8) & 255, (L >> 16) & 255, (L >>> 24) & 255, ...body]);
}

/** Interleaved PCM WAV encoder (16 or 24-bit), with optional RIFF INFO tags after the audio data. */
export function encodeWav(channels: Float32Array[], sampleRate: number, bitDepth: 16 | 24 = 16, info?: Record<string, string>): ArrayBuffer {
  const nCh = channels.length;
  const len = channels[0].length;
  const bps = bitDepth / 8;
  const dataLen = len * nCh * bps;
  const pad = dataLen & 1;
  const list = info ? infoChunk(info) : new Uint8Array(0);
  const buf = new ArrayBuffer(44 + dataLen + pad + list.length);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  new Uint8Array(buf, 44 + dataLen + pad).set(list);
  str(0, 'RIFF'); v.setUint32(4, 36 + dataLen + pad + list.length, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nCh, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nCh * bps, true);
  v.setUint16(32, nCh * bps, true); v.setUint16(34, bitDepth, true);
  str(36, 'data'); v.setUint32(40, dataLen, true);
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < nCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      if (bitDepth === 16) { v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
      else {
        const x = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
        v.setUint8(o, x & 0xff); v.setUint8(o + 1, (x >> 8) & 0xff); v.setUint8(o + 2, (x >> 16) & 0xff); o += 3;
      }
    }
  }
  return buf;
}

/** Minimal PCM WAV reader (16/24/32-bit int, 32-bit float) used by tests and tools. */
export function decodeWav(buf: ArrayBuffer): { sampleRate: number; channels: Float32Array[] } {
  const v = new DataView(buf);
  let p = 12, fmt = 1, nCh = 1, sr = 44100, bits = 16;
  let data: { off: number; len: number } | null = null;
  while (p + 8 <= v.byteLength) {
    const id = String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
    const size = v.getUint32(p + 4, true);
    if (id === 'fmt ') { fmt = v.getUint16(p + 8, true); nCh = v.getUint16(p + 10, true); sr = v.getUint32(p + 12, true); bits = v.getUint16(p + 22, true); }
    if (id === 'data') { data = { off: p + 8, len: Math.min(size, v.byteLength - p - 8) }; break; }
    p += 8 + size + (size & 1);
  }
  if (!data) throw new Error('No data chunk');
  const bps = bits / 8;
  const frames = Math.floor(data.len / (bps * nCh));
  const ch = Array.from({ length: nCh }, () => new Float32Array(frames));
  let o = data.off;
  for (let i = 0; i < frames; i++) for (let c = 0; c < nCh; c++) {
    let s: number;
    if (fmt === 3) s = v.getFloat32(o, true);
    else if (bits === 16) s = v.getInt16(o, true) / 0x8000;
    else if (bits === 24) { let x = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16); if (x & 0x800000) x -= 0x1000000; s = x / 0x800000; }
    else s = v.getInt32(o, true) / 0x80000000;
    ch[c][i] = s; o += bps;
  }
  return { sampleRate: sr, channels: ch };
}
