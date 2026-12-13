export type MidiMsg =
  | { type: 'on' | 'off'; note: number; velocity: number }
  /** release every note held from MIDI: controller unplugged, All Notes Off / All Sound Off received */
  | { type: 'allOff'; reason: 'disconnect' | 'cc' }
  /** anything else (a knob, button, pitch bend…): shown in words so you can see what a control sends */
  | { type: 'other'; text: string };
export type MidiHandler = (msg: MidiMsg) => void;

export interface MidiStatus { supported: boolean; enabled: boolean; inputs: string[]; error?: string; lost?: string }

/** Web MIDI controller input. Everything else works when this is unavailable. */
export async function connectMidi(onMsg: MidiHandler, onStatus: (s: MidiStatus) => void): Promise<void> {
  const nav = navigator as Navigator & { requestMIDIAccess?: (o?: { sysex: boolean }) => Promise<MIDIAccess> };
  if (!nav.requestMIDIAccess) { onStatus({ supported: false, enabled: false, inputs: [] }); return; }
  try {
    const access = await nav.requestMIDIAccess({ sysex: false });
    const known = new Map<string, string>();
    const bind = (e?: MIDIConnectionEvent) => {
      const names: string[] = [];
      const live = new Set<string>();
      access.inputs.forEach((input) => {
        if (input.state === 'disconnected') return;
        live.add(input.id);
        known.set(input.id, input.name ?? 'MIDI input');
        names.push(input.name ?? 'MIDI input');
        input.onmidimessage = (ev: MIDIMessageEvent) => {
          const d = ev.data;
          if (!d || d.length < 2) return;
          const cmd = d[0] & 0xf0;
          if (cmd === 0x90 && d.length > 2 && d[2] > 0) onMsg({ type: 'on', note: d[1], velocity: d[2] / 127 });
          else if (cmd === 0x80 || (cmd === 0x90 && d[2] === 0)) onMsg({ type: 'off', note: d[1], velocity: 0 });
          else if (cmd === 0xb0 && (d[1] === 120 || d[1] === 123)) onMsg({ type: 'allOff', reason: 'cc' });
          else if (cmd === 0xb0) onMsg({ type: 'other', text: `Control ${d[1]} = ${d[2] ?? 0}` });
          else if (cmd === 0xc0) onMsg({ type: 'other', text: `Program change ${d[1] + 1}` });
          else if (cmd === 0xe0) onMsg({ type: 'other', text: 'Pitch bend' });
        };
      });
      let lost: string | undefined;
      for (const [id, name] of known) if (!live.has(id)) { lost = name; known.delete(id); }
      if (lost || (e?.port?.type === 'input' && e.port.state === 'disconnected')) {
        // a controller vanished mid-performance: its note-offs will never arrive
        onMsg({ type: 'allOff', reason: 'disconnect' });
      }
      onStatus({ supported: true, enabled: true, inputs: names, lost: lost ?? (e?.port?.state === 'disconnected' ? e.port.name ?? 'MIDI input' : undefined) });
    };
    access.onstatechange = (e) => bind(e as MIDIConnectionEvent);
    bind();
  } catch (e) {
    onStatus({ supported: true, enabled: false, inputs: [], error: (e as Error).message });
  }
}
