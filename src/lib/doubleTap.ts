/**
 * Double-tap on touch screens acts as a double-click everywhere in the app (choose a sound, make a clip, delete a
 * note, rename a track…). Some mobile browsers never send dblclick for a double tap, others do: this sends one
 * itself and drops the browser's own if it follows, so each double tap counts once.
 */
export function installDoubleTap() {
  let last: { t: number; x: number; y: number; el: Element } | null = null;
  let sentAt = -Infinity;
  let pending: number | null = null;
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    const el = e.target as Element | null;
    if (!el) return;
    const now = performance.now();
    if (last && now - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30 && (last.el === el || last.el.contains(el) || el.contains(last.el))) {
      last = null;
      // after the tap's own click has run
      pending = window.setTimeout(() => {
        pending = null;
        sentAt = performance.now();
        el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, button: 0, detail: 2, view: window }));
      }, 0);
      return;
    }
    last = { t: now, x: e.clientX, y: e.clientY, el };
  }, true);
  window.addEventListener('dblclick', (e) => {
    if (!e.isTrusted) return;
    if (pending != null) { clearTimeout(pending); pending = null; return; } // the browser sent its own: use that one
    if (performance.now() - sentAt < 600) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
}
