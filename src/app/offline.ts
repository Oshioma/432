import { createStore } from '../lib/createStore';

/**
 * Offline: the service worker keeps the app on the device (see src/sw/sw.template.js), and the browser is asked to
 * keep this site's storage (songs, sounds) rather than clear it when space runs low.
 *
 * Automated browsers (tests) skip the service worker unless localStorage 432.sw = "on", so request mocking in the
 * other test stages keeps working; the offline stage turns it on.
 */
export const offlineState = createStore<{ ready: boolean; persisted: boolean | null }>({ ready: false, persisted: null });

export function registerOffline() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  let wanted = true;
  try { wanted = !navigator.webdriver || localStorage.getItem('432.sw') === 'on'; } catch { /* private mode */ }
  if (!wanted) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(async (reg) => {
      await navigator.serviceWorker.ready;
      offlineState.set({ ready: !!reg.active });
    }).catch(() => { /* no offline support in this browser: the app works as before */ });
  });
  void navigator.storage?.persisted?.().then((p) => offlineState.set({ persisted: p })).catch(() => {});
}

/** Ask the browser to keep songs and sounds (it may decide by itself; installed apps are usually granted). */
export async function keepStorage(): Promise<boolean> {
  try {
    const p = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
    offlineState.set({ persisted: p });
    return p;
  } catch { return false; }
}
