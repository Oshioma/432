/**
 * Duration-preserving pitch shift: WSOLA time-scale modification followed by
 * Catmull-Rom resampling. A fixed shift keeps the performance's own pitch bends and
 * vibrato (it is a uniform offset, not pitch correction). Output length === input length.
 */

function hann(n: number): Float32Array {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

/** WSOLA time stretch. alpha = output length / input length. Channels share the same frame offsets. */
export function timeStretch(channels: Float32Array[], sampleRate: number, alpha: number): Float32Array[] {
  const len = channels[0].length;
  const outLen = Math.max(1, Math.round(len * alpha));
  if (Math.abs(alpha - 1) < 1e-9) return channels.map((c) => c.slice());
  let N = 1;
  while (N < sampleRate * 0.04) N <<= 1; // ~46 ms at 44.1/48 kHz -> 2048
  const Hs = N / 2;
  const Ha = Hs / alpha;
  const tol = Math.floor(N / 4);
  const win = hann(N);
  // mono guide signal for similarity search
  const guide = new Float32Array(len);
  for (const c of channels) for (let i = 0; i < len; i++) guide[i] += c[i] / channels.length;

  const out = channels.map(() => new Float32Array(outLen + N));
  const norm = new Float32Array(outLen + N);
  const frames = Math.ceil(outLen / Hs) + 1;
  let prevPos = 0;
  const cmpLen = Hs; // compare the overlap region
  const at = (i: number) => (i >= 0 && i < len ? guide[i] : 0);

  for (let k = 0; k < frames; k++) {
    const outPos = k * Hs;
    const nominal = Math.round(k * Ha);
    let best = nominal;
    if (k > 0) {
      const target = prevPos + Hs; // natural continuation of the previous frame
      let bestScore = -Infinity;
      const search = (d: number, step: number) => {
        const cand = nominal + d;
        let s = 0, e = 1e-9;
        for (let j = 0; j < cmpLen; j += step) {
          const a = at(cand + j);
          s += a * at(target + j);
          e += a * a;
        }
        const score = s / Math.sqrt(e);
        if (score > bestScore) { bestScore = score; best = cand; }
      };
      for (let d = -tol; d <= tol; d += 4) search(d, 4);
      const coarse = best - nominal;
      bestScore = -Infinity;
      for (let d = Math.max(-tol, coarse - 4); d <= Math.min(tol, coarse + 4); d++) search(d, 1);
    }
    best = Math.max(0, best);
    for (let ch = 0; ch < channels.length; ch++) {
      const src = channels[ch], dst = out[ch];
      for (let j = 0; j < N; j++) {
        const si = best + j;
        if (si >= len) break;
        dst[outPos + j] += src[si] * win[j];
      }
    }
    for (let j = 0; j < N; j++) norm[outPos + j] += win[j];
    prevPos = best;
  }
  return out.map((o) => {
    const r = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) r[i] = norm[i] > 1e-3 ? o[i] / norm[i] : o[i];
    return r;
  });
}

function cubic(x: Float32Array, pos: number): number {
  const i = Math.floor(pos);
  const t = pos - i;
  const n = x.length;
  const g = (k: number) => x[k < 0 ? 0 : k >= n ? n - 1 : k];
  const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

/** Read `x` at speed `rate` producing exactly `outLen` samples. */
export function resample(x: Float32Array, rate: number, outLen: number): Float32Array {
  const y = new Float32Array(outLen);
  for (let n = 0; n < outLen; n++) y[n] = cubic(x, n * rate);
  return y;
}

/** Shift pitch by `cents` while keeping exact length (and therefore timing and tempo). */
export function pitchShift(channels: Float32Array[], sampleRate: number, cents: number): Float32Array[] {
  const len = channels[0].length;
  if (Math.abs(cents) < 0.01) return channels.map((c) => c.slice());
  const r = Math.pow(2, cents / 1200);
  const stretched = timeStretch(channels, sampleRate, r); // length ≈ len * r
  return stretched.map((s) => resample(s, s.length / len, len));
}
