export type MidiHandler = (msg: { type: 'on' | 'off'; note: number; velocity: number }) => void;

export interface MidiStatus { supported: boolean; enabled: boolean; inputs: string[]; error?: string }

/** Web MIDI controller input. Everything else works when this is unavailable. */
export async function connectMidi(onMsg: MidiHandler, onStatus: (s: MidiStatus) => void): Promise<void> {
  const nav = navigator as Navigator & { requestMIDIAccess?: (o?: { sysex: boolean }) => Promise<MIDIAccess> };
  if (!nav.requestMIDIAccess) { onStatus({ supported: false, enabled: false, inputs: [] }); return; }
  try {
    const access = await nav.requestMIDIAccess({ sysex: false });
    const bind = () => {
      const names: string[] = [];
      access.inputs.forEach((input) => {
        names.push(input.name ?? 'MIDI input');
        input.onmidimessage = (e: MIDIMessageEvent) => {
          const d = e.data;
          if (!d || d.length < 3) return;
          const cmd = d[0] & 0xf0;
          if (cmd === 0x90 && d[2] > 0) onMsg({ type: 'on', note: d[1], velocity: d[2] / 127 });
          else if (cmd === 0x80 || (cmd === 0x90 && d[2] === 0)) onMsg({ type: 'off', note: d[1], velocity: 0 });
        };
      });
      onStatus({ supported: true, enabled: true, inputs: names });
    };
    access.onstatechange = bind;
    bind();
  } catch (e) {
    onStatus({ supported: true, enabled: false, inputs: [], error: (e as Error).message });
  }
}
