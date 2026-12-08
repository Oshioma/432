import { createStore } from '../lib/createStore';
import { idb } from './db';
import { CUSTOM_SLOTS, snapshotPad, SOUND_FAMILIES, type CustomSound, type SoundFamily } from '../core/padSounds';
import type { DrumPad, SynthParams } from '../core/types';
import { SYNTH_FAMILIES, type SynthFamily } from '../core/synthSounds';
import { supabase } from '../cloud/supabase';
import { downloadAssets, syncStore, uploadAsset } from '../cloud/sync';

/**
 * The user's own sounds (the “Custom” chip): as many as you like per family (slots numbered from 0; a removed one
 * leaves a free slot that the next save reuses) — every drum instrument, and the Bass / Keys / Pad
 * synth libraries (those slots hold synth settings).
 *
 * - Kept on this device in IndexedDB, so they survive a refresh and work offline / signed out.
 * - When signed in they sync to the account (table `custom_sounds`, owner-only RLS): every device signed in to the
 *   same account sees the same slots. Each slot merges on its own — the newest change wins, and clearing a slot
 *   syncs too (stored as an empty row). A sound built from a sample uploads that sample once, like project audio.
 * - Sounds made while signed out join the account at the next sign-in. Sounds that came from an account are
 *   removed from this device on sign-out (they stay in the cloud), and never leak into a different account.
 * - A pad that uses a custom sound carries its full settings, so projects stay complete if a slot changes later.
 */
export interface Slot { sound: CustomSound | null; stamp: number }
export type CustomFamily = SoundFamily | SynthFamily;
const ALL: CustomFamily[] = [...SOUND_FAMILIES, ...SYNTH_FAMILIES];
type Slots = Record<CustomFamily, Slot[]>;
const allEmpty = (): Slots => Object.fromEntries(ALL.map((f) => [f, empty()])) as Slots;
interface Saved extends Slots { owner: string | null }

const KEY = 'customSounds:v2';
const FAMILIES: CustomFamily[] = ALL;
const empty = (): Slot[] => [{ sound: null, stamp: 0 }];

export const customSounds = createStore<Slots & { loaded: boolean; syncing: boolean; error: string | null }>({
  ...allEmpty(), loaded: false, syncing: false, error: null,
});

let owner: string | null = null;
let started = false;
let lastSync = 0;
let syncing: Promise<void> | null = null;

const userId = () => syncStore.get().user?.id ?? null;

async function persist() {
  const s = customSounds.get();
  const saved = { owner, ...Object.fromEntries(ALL.map((f) => [f, s[f]])) } as Saved;
  await idb.kvSet(KEY, saved);
}

function setFamily(family: CustomFamily, slots: Slot[]) { customSounds.set({ [family]: slots } as Partial<Slots>); }

export async function loadCustomSounds() {
  if (started) return;
  started = true;
  let saved = await idb.kvGet<Saved>(KEY);
  if (!saved) {
    // first run after the kick-only version: bring those slots over (stamped now so they upload at next sign-in)
    const old = await idb.kvGet<(CustomSound | null)[]>('customKicks');
    saved = { owner: null, ...allEmpty() };
    old?.forEach((c, i) => { if (c && i < CUSTOM_SLOTS) saved!.kick[i] = { sound: c, stamp: Date.now() }; }); // (the old version had 9)
  }
  owner = saved.owner;
  customSounds.set({ ...Object.fromEntries(ALL.map((f) => [f, fill(saved![f])])), loaded: true });
  await persist();

  let prev = userId();
  syncStore.subscribe(() => {
    const u = userId();
    if (u === prev) return;
    prev = u;
    if (u) void syncCustomSounds(true);
    else void forgetAccountSounds();
  });
  window.addEventListener('focus', () => void syncCustomSounds());
  window.setInterval(() => { if (document.visibilityState === 'visible') void syncCustomSounds(); }, 60000);
  if (syncStore.get().authReady && !userId() && owner) await forgetAccountSounds();
  if (userId()) await syncCustomSounds(true);
}

/** The slots, with no gaps and always one free slot to save into. */
function fill(a: Slot[] | undefined): Slot[] {
  const out = Array.from({ length: a?.length ?? 0 }, (_, i) => a?.[i] ?? { sound: null, stamp: 0 });
  if (!out.some((x) => !x.sound)) out.push({ sound: null, stamp: 0 });
  return out;
}
/** Where the next sound of this family is saved: the first free slot. */
export const freeSlot = (family: CustomFamily) => customSounds.get()[family].findIndex((x) => !x.sound);

/** Signed out: sounds that came from an account leave this device (they are safe in the cloud). */
async function forgetAccountSounds() {
  if (!owner) return;
  owner = null;
  customSounds.set({ ...allEmpty(), error: null });
  await persist();
}

/** Two-way merge with the account, slot by slot (newest wins). */
export function syncCustomSounds(force = false): Promise<void> {
  const u = userId();
  if (!supabase || !u || !navigator.onLine) return Promise.resolve();
  if (!force && Date.now() - lastSync < 15000) return syncing ?? Promise.resolve();
  if (syncing) return syncing;
  lastSync = Date.now();
  syncing = (async () => {
    customSounds.set({ syncing: true });
    try {
      if (owner && owner !== u) { // another account's sounds were on this device: never upload them into this one
        customSounds.set(allEmpty());
      }
      owner = u;
      const { data, error } = await supabase!.from('custom_sounds').select('family,slot,data,asset_id,updated_at');
      if (error) throw new Error(error.message);
      for (const family of FAMILIES) {
        const slots = [...customSounds.get()[family]];
        const remoteMax = Math.max(-1, ...(data ?? []).filter((x: { family: string }) => x.family === family).map((x: { slot: number }) => x.slot));
        while (slots.length <= remoteMax) slots.push({ sound: null, stamp: 0 });
        for (let i = 0; i < slots.length; i++) {
          const r = (data ?? []).find((x: { family: string; slot: number }) => x.family === family && x.slot === i) as
            { data: CustomSound | null; asset_id: string | null; updated_at: string } | undefined;
          const rStamp = r ? Date.parse(r.updated_at) : 0;
          const l = slots[i];
          if (rStamp > l.stamp) {
            if (r!.asset_id) await downloadAssets(null, u, [r!.asset_id]);
            slots[i] = { sound: r!.data, stamp: rStamp };
          } else if (l.stamp > rStamp) {
            await push(u, family, i, l);
          }
        }
        setFamily(family, fill(slots));
      }
      customSounds.set({ error: null });
    } catch (e) {
      customSounds.set({ error: `Custom sounds didn't sync: ${(e as Error).message}` });
    } finally {
      await persist();
      customSounds.set({ syncing: false });
      syncing = null;
    }
  })();
  return syncing;
}

async function push(u: string, family: CustomFamily, slot: number, l: Slot) {
  const asset = l.sound?.pad?.voice === 'sample' ? l.sound.pad.assetId ?? null : null;
  if (asset) await uploadAsset(u, asset);
  const { error } = await supabase!.from('custom_sounds').upsert(
    { owner: u, family, slot, data: l.sound, asset_id: asset, updated_at: new Date(l.stamp).toISOString() },
    { onConflict: 'owner,family,slot' },
  );
  if (error) throw new Error(error.message);
}

async function change(family: CustomFamily, slot: number, sound: CustomSound | null) {
  const slots = [...customSounds.get()[family]];
  while (slots.length <= slot) slots.push({ sound: null, stamp: 0 });
  const l: Slot = { sound, stamp: Math.max(Date.now(), slots[slot].stamp + 1) };
  slots[slot] = l;
  setFamily(family, fill(slots));
  await persist();
  const u = userId();
  if (supabase && u && navigator.onLine) {
    try { owner = u; await push(u, family, slot, l); customSounds.set({ error: null }); await persist(); }
    catch (e) { customSounds.set({ error: `Saved on this device; it will sync later (${(e as Error).message})` }); }
  }
}

export async function saveCustomSound(family: SoundFamily, slot: number, name: string, pad: DrumPad): Promise<CustomSound> {
  const sound: CustomSound = { id: crypto.randomUUID(), name: name.trim().slice(0, 24) || `My ${family} ${slot + 1}`, pad: snapshotPad(pad) };
  await change(family, slot, sound);
  return sound;
}

export async function clearCustomSound(family: CustomFamily, slot: number) {
  await change(family, slot, null);
}

/** Bass / Keys / Pad: save synth settings into a Custom slot (`id`: keep the slot's sound id — Save / Rename). */
export async function saveCustomSynth(family: SynthFamily, slot: number, name: string, synth: SynthParams, id?: string): Promise<CustomSound> {
  const label = { synthbass: 'bass', keys: 'keys', synthpad: 'pad', bells: 'bell' }[family];
  const sound: CustomSound = { id: id ?? crypto.randomUUID(), name: name.trim().slice(0, 24) || `My ${label} ${slot + 1}`, pad: {}, synth: { ...structuredClone(synth), role: family } };
  await change(family, slot, sound);
  return sound;
}

/** Rename one of your sounds (any family), keeping its id and settings. */
export async function renameCustomSound(family: CustomFamily, slot: number, name: string) {
  const c = customSounds.get()[family][slot]?.sound;
  const n = name.trim().slice(0, 24);
  if (!c || !n) return;
  await change(family, slot, { ...c, name: n });
}
