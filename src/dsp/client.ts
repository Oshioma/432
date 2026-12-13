import type { PitchEstimate } from '../core/types';

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

function w(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./pitchWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      e.data.ok ? p.resolve(e.data) : p.reject(new Error(e.data.error));
    };
    // the worker could not start (e.g. its file could not load with no connection): fail what is waiting, with a
    // reason, instead of waiting for ever — and start afresh next time
    worker.onerror = (e) => {
      e.preventDefault?.();
      const msg = navigator.onLine ? 'Audio processing could not start — try reloading the page' : 'Audio processing is not available offline yet — reload once while online so the studio can keep it on this device';
      for (const p of pending.values()) p.reject(new Error(msg));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

export function shiftInWorker(channels: Float32Array[], sampleRate: number, cents: number): Promise<Float32Array[]> {
  const id = ++seq;
  const copies = channels.map((c) => c.slice());
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: (d) => resolve(d.channels), reject });
    w().postMessage({ id, op: 'shift', channels: copies, sampleRate, cents }, copies.map((c) => c.buffer));
  });
}

export function estimateInWorker(mono: Float32Array, sampleRate: number): Promise<PitchEstimate | null> {
  const id = ++seq;
  const copy = mono.slice();
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: (d) => resolve(d.estimate), reject });
    w().postMessage({ id, op: 'estimate', mono: copy, sampleRate }, [copy.buffer]);
  });
}

export function renderInWorker(channels: Float32Array[], sampleRate: number, spec: { cents: number; stretch: number; regions: { from: number; to: number; cents: number }[] }): Promise<Float32Array[]> {
  const id = ++seq;
  const copies = channels.map((c) => c.slice());
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: (d) => resolve(d.channels), reject });
    w().postMessage({ id, op: 'render', channels: copies, sampleRate, spec }, copies.map((c) => c.buffer));
  });
}

export function pitchTrackInWorker(mono: Float32Array, sampleRate: number): Promise<{ hop: number; freqs: Float32Array; clarity: Float32Array }> {
  const id = ++seq;
  const copy = mono.slice();
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: (d) => resolve(d.track), reject });
    w().postMessage({ id, op: 'track', mono: copy, sampleRate }, [copy.buffer]);
  });
}
