/// <reference lib="webworker" />
import { pitchShift, renderAudio, type RenderSpecLike } from './pitchShift';
import { estimateClipPitch, pitchTrack } from './pitchDetect';

type Req =
  | { id: number; op: 'shift'; channels: Float32Array[]; sampleRate: number; cents: number }
  | { id: number; op: 'estimate'; mono: Float32Array; sampleRate: number }
  | { id: number; op: 'render'; channels: Float32Array[]; sampleRate: number; spec: RenderSpecLike }
  | { id: number; op: 'track'; mono: Float32Array; sampleRate: number };

self.onmessage = (e: MessageEvent<Req>) => {
  const m = e.data;
  try {
    if (m.op === 'shift') {
      const out = pitchShift(m.channels, m.sampleRate, m.cents);
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, channels: out }, out.map((c) => c.buffer));
    } else if (m.op === 'render') {
      const out = renderAudio(m.channels, m.sampleRate, m.spec);
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, channels: out }, out.map((c) => c.buffer));
    } else if (m.op === 'track') {
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, track: pitchTrack(m.mono, m.sampleRate) });
    } else {
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, estimate: estimateClipPitch(m.mono, m.sampleRate) });
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: m.id, ok: false, error: String(err) });
  }
};
