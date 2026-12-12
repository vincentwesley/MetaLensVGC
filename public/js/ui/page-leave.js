// Last chance to save: runs fn when the page is hidden, frozen or closed (phones may drop a page without unload).
/** Returns an unsubscribe. */
export function onPageLeave(fn, win = globalThis) {
  if (!win?.addEventListener) return () => {};
  const vis = () => { if (win.document?.visibilityState === 'hidden') fn(); };
  win.addEventListener('pagehide', fn);
  win.addEventListener('beforeunload', fn);
  win.document?.addEventListener?.('visibilitychange', vis);
  return () => {
    win.removeEventListener('pagehide', fn);
    win.removeEventListener('beforeunload', fn);
    win.document?.removeEventListener?.('visibilitychange', vis);
  };
}
