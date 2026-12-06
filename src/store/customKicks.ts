import { createStore } from '../lib/createStore';
import { idb } from './db';
import { CUSTOM_SLOTS, snapshotPad, type CustomKick } from '../core/padSounds';
import type { DrumPad } from '../core/types';

/**
 * The user's own kicks (the “Custom” chip): 9 slots kept on this device in IndexedDB, so they survive a refresh and
 * are shared by every project here. A pad that uses one carries the full settings itself, so projects stay complete
 * (and back up / export correctly) even if the slot is later cleared.
 */
const KEY = 'customKicks';
export const customKicks = createStore<{ slots: (CustomKick | null)[]; loaded: boolean }>({ slots: Array(CUSTOM_SLOTS).fill(null), loaded: false });

export async function loadCustomKicks() {
  const saved = await idb.kvGet<(CustomKick | null)[]>(KEY);
  const slots = Array.from({ length: CUSTOM_SLOTS }, (_, i) => saved?.[i] ?? null);
  customKicks.set({ slots, loaded: true });
}

async function persist(slots: (CustomKick | null)[]) {
  customKicks.set({ slots });
  await idb.kvSet(KEY, slots);
}

export async function saveCustomKick(slot: number, name: string, pad: DrumPad): Promise<CustomKick> {
  const kick: CustomKick = { id: crypto.randomUUID(), name: name.trim().slice(0, 24) || `My kick ${slot + 1}`, pad: snapshotPad(pad) };
  const slots = [...customKicks.get().slots]; slots[slot] = kick;
  await persist(slots);
  return kick;
}

export async function clearCustomKick(slot: number) {
  const slots = [...customKicks.get().slots]; slots[slot] = null;
  await persist(slots);
}
