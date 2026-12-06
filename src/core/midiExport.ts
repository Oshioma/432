import { collectEvents, type ScheduledEvent } from './schedule';
import { CENTS_440_TO_432 } from './tuning';
import type { Project, Track } from './types';

/**
 * Standard MIDI File (type 1) export. Notes come from the same event collector as playback, so arrangement,
 * trims, loops-in-clips and swing are exactly what you hear. Audio clips are not MIDI and are not included.
 *
 * Tuning: MIDI has no "A4" field, so the file carries it three ways, from most to least widely honoured:
 *  1. Text / marker meta events: "Tuning: A4 = 432 Hz (12-TET) …" (always visible in a DAW's event list).
 *  2. MIDI Tuning Standard universal real-time SysEx "Master Fine Tuning" (F0 7F 7F 04 03 lsb msb F7) of
 *     −31.77 cents, which hardware and some soft synths apply.
 *  3. RPN 1 "Channel Fine Tuning" of −31.77 cents on every channel used (GM2 / most hardware synths).
 * DAWs generally ignore 2 and 3 for their own instruments — set the project/instrument master tune to 432 Hz.
 */
export const PPQ = 480;

const GM_DRUM: Record<string, number> = { kick: 36, akick: 36, snare: 38, asnare: 38, rim: 37, clap: 39, hat: 42, ahat: 42, openhat: 46, shaker: 70, tom: 45, '808': 35, ride: 51, crash: 49, conga: 63, bongo: 60, djembe: 64, tambourine: 54, clave: 75, cowbell: 56 };

function vlq(n: number): number[] {
  n = Math.max(0, Math.round(n));
  const out = [n & 0x7f];
  while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80);
  return out;
}
const str = (s: string) => Array.from(new TextEncoder().encode(s));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number) => [(n >> 8) & 255, n & 255];

interface Ev { tick: number; order: number; bytes: number[] }
function chunk(events: Ev[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const data: number[] = [];
  let last = 0;
  for (const e of events) { data.push(...vlq(e.tick - last), ...e.bytes); last = e.tick; }
  data.push(0, 0xff, 0x2f, 0x00);
  return [...str('MTrk'), ...u32(data.length), ...data];
}
const meta = (type: number, payload: number[]) => [0xff, type, ...vlq(payload.length), ...payload];

/** 14-bit fine-tuning value for ±100 cents around 8192 (MTS master fine tuning and RPN 1 use the same scale). */
export function fineTuneValue(cents: number) {
  return Math.max(0, Math.min(16383, Math.round(8192 + (cents / 100) * 8192)));
}

export function drumNoteFor(t: Track, padIndex: number): number {
  const pad = t.drums?.pads[padIndex];
  if (!pad) return 36 + padIndex;
  if (pad.voice !== 'sample' && GM_DRUM[pad.voice] != null) return /open/i.test(pad.name) && pad.voice === 'ahat' ? 46 : GM_DRUM[pad.voice];
  return Math.min(81, 35 + padIndex);
}

export function exportMidiFile(p: Project): Uint8Array {
  const tick = (beat: number) => Math.round(beat * PPQ);
  const cents = CENTS_440_TO_432; // ≈ −31.77
  const ft = fineTuneValue(cents);
  const tuningText = `Tuning: A4 = 432 Hz (12-TET). Set your DAW / instrument master tune to 432 Hz (${cents.toFixed(2)} cents from 440). Exported from 432 Studio.`;

  // conductor track
  const conductor: Ev[] = [
    { tick: 0, order: 0, bytes: meta(0x03, str(p.name.slice(0, 120))) },
    { tick: 0, order: 1, bytes: meta(0x01, str(tuningText)) },
    { tick: 0, order: 2, bytes: meta(0x51, (() => { const us = Math.round(60_000_000 / p.bpm); return [(us >> 16) & 255, (us >> 8) & 255, us & 255]; })()) },
    { tick: 0, order: 3, bytes: meta(0x58, [p.beatsPerBar, 2, 24, 8]) },
    { tick: 0, order: 4, bytes: meta(0x06, str('A4 = 432 Hz')) },
    // MTS master fine tuning (universal real-time SysEx): F0 7F <dev 7F> 04 03 lsb msb F7, length-prefixed in SMF
    { tick: 0, order: 5, bytes: [0xf0, ...vlq(7), 0x7f, 0x7f, 0x04, 0x03, ft & 0x7f, (ft >> 7) & 0x7f, 0xf7] },
  ];
  for (const s of [...(p.sections ?? [])].sort((a, b) => a.start - b.start)) conductor.push({ tick: tick(s.start), order: 6, bytes: meta(0x06, str(s.name.slice(0, 60))) });

  const events = collectEvents(p, 0, Infinity);
  const chunks: number[][] = [chunk(conductor)];
  let nextCh = 0;
  for (const t of p.tracks) {
    if (t.kind === 'audio') continue;
    const evs = events.filter((e): e is Exclude<ScheduledEvent, { kind: 'audio' }> => e.trackId === t.id && e.kind !== 'audio');
    if (!evs.length) continue;
    const drums = t.kind === 'drums';
    let ch = 9;
    if (!drums) { ch = nextCh; nextCh = nextCh + 1 === 9 ? 10 : (nextCh + 1) % 16; }
    const list: Ev[] = [
      { tick: 0, order: 0, bytes: meta(0x03, str(t.name.slice(0, 120))) },
      { tick: 0, order: 1, bytes: meta(0x01, str(drums ? 'Drums (GM channel 10; unpitched pads keep their designed pitch)' : `${t.kind === 'synth' ? t.synth?.preset ?? 'Synth' : 'Sampler'} · A4 = 432 Hz`)) },
    ];
    if (!drums) {
      // RPN 1 channel fine tuning, then null the RPN
      [[101, 0], [100, 1], [6, (ft >> 7) & 0x7f], [38, ft & 0x7f], [101, 127], [100, 127]].forEach(([cc, v], i) =>
        list.push({ tick: 0, order: 2 + i, bytes: [0xb0 | ch, cc, v] }));
      list.push({ tick: 0, order: 9, bytes: [0xb0 | ch, 7, Math.round(Math.min(1, t.volume / 1.5 * 1.27) * 100)] });
      list.push({ tick: 0, order: 10, bytes: [0xb0 | ch, 10, Math.round(64 + t.pan * 63)] });
    }
    for (const e of evs) {
      const note = e.kind === 'note' ? e.pitch : drumNoteFor(t, e.padIndex);
      const vel = Math.max(1, Math.min(127, Math.round(e.velocity * 127)));
      const on = tick(e.beat), off = Math.max(on + 1, tick(e.beat + (e.kind === 'note' ? e.lengthBeats : 0.25)));
      if (note < 0 || note > 127) continue;
      list.push({ tick: on, order: 20, bytes: [0x90 | ch, note, vel] });
      list.push({ tick: off, order: 15, bytes: [0x80 | ch, note, 0] }); // note-offs sort before note-ons at the same tick
    }
    chunks.push(chunk(list));
  }
  const header = [...str('MThd'), ...u32(6), ...u16(1), ...u16(chunks.length), ...u16(PPQ)];
  return new Uint8Array([...header, ...chunks.flat()]);
}
