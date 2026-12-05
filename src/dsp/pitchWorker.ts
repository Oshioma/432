/// <reference lib="webworker" />
import { pitchShift } from './pitchShift';
import { estimateClipPitch } from './pitchDetect';

type Req =
  | { id: number; op: 'shift'; channels: Float32Array[]; sampleRate: number; cents: number }
  | { id: number; op: 'estimate'; mono: Float32Array; sampleRate: number };

self.onmessage = (e: MessageEvent<Req>) => {
  const m = e.data;
  try {
    if (m.op === 'shift') {
      const out = pitchShift(m.channels, m.sampleRate, m.cents);
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, channels: out }, out.map((c) => c.buffer));
    } else {
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, estimate: estimateClipPitch(m.mono, m.sampleRate) });
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: m.id, ok: false, error: String(err) });
  }
};
