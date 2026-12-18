// Saving tool state in localStorage so a refresh, a closed tab or a phone that drops the page loses nothing.
// Pure helpers (storage is passed in), shared by the Draft and Teambuilder tools; tested in test/persist.test.js.

/** Parse a saved value; null when missing, corrupt or the storage is blocked. Never throws. */
export function readJSON(storage, key) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

/**
 * Copy a saved value this version can't read to `<key>.unreadable-<time>` before anything writes over it, so a
 * corrupt save or one from a newer version is never lost (it can be recovered by hand or by a later version).
 * Skips the copy when an identical backup already exists. Returns the backup key (new or existing), or null when
 * there was nothing to keep or the copy couldn't be written. Never throws.
 */
export function keepUnreadable(storage, key, now = Date.now()) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const prefix = `${key}.unreadable-`;
    const n = typeof storage.length === 'number' ? storage.length : 0;
    for (let i = 0; i < n; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(prefix) && storage.getItem(k) === raw) return k;
    }
    const bak = prefix + now;
    storage.setItem(bak, raw);
    return bak;
  } catch { return null; }
}

/** Write a value; false when the storage is full or blocked. Never throws. */
export function writeJSON(storage, key, value) {
  try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/**
 * Fill a saved object's missing keys from defaults, one level deep for plain objects (so a save from an older
 * version gains new fields with their defaults, and an old field of the wrong type falls back).
 */
export function withDefaults(defaults, saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return structuredCloneSafe(defaults);
  const out = { ...saved };
  for (const [k, d] of Object.entries(defaults)) {
    const v = saved[k];
    if (v === undefined || v === null) { out[k] = structuredCloneSafe(d); continue; }
    if (Array.isArray(d)) { if (!Array.isArray(v)) out[k] = structuredCloneSafe(d); continue; }
    if (d && typeof d === 'object') {
      out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...structuredCloneSafe(d), ...v } : structuredCloneSafe(d);
      continue;
    }
    if (d !== null && typeof v !== typeof d) out[k] = d;
  }
  return out;
}
const structuredCloneSafe = (x) => (x && typeof x === 'object' ? JSON.parse(JSON.stringify(x)) : x);

/**
 * Characters this origin's localStorage holds (keys plus values). Browsers cap it at about 5 million characters,
 * and every write fails once it is full. Returns 0 when the storage can't be read. Never throws.
 */
export function storageUsed(storage) {
  try {
    let n = 0;
    const len = typeof storage?.length === 'number' ? storage.length : 0;
    for (let i = 0; i < len; i++) {
      const k = storage.key(i);
      if (k != null) n += k.length + (storage.getItem(k)?.length || 0);
    }
    return n;
  } catch { return 0; }
}
/** About 70% of the smallest common localStorage cap: past this, warn before saves start to fail. */
export const NEAR_FULL = 3_500_000;
export const nearFull = (storage, limit = NEAR_FULL) => storageUsed(storage) >= limit;

/**
 * A debounced saver: save() schedules a write, flush() writes now if one is pending (call it when the page is
 * hidden or closed). write() returns false on failure; onError runs once per failure streak. After a write that
 * worked, isNearFull() is asked and onNearFull runs once per saver (storage almost full, saves may fail soon).
 */
export function makeSaver(write, { delay = 150, onError = () => {}, isNearFull = () => false, onNearFull = () => {}, timers = globalThis } = {}) {
  let timer = null, pending = false, failing = false, warned = false;
  const run = () => {
    timer = null;
    if (!pending) return true;
    pending = false;
    const ok = write();
    if (!ok && !failing) onError();
    failing = !ok;
    if (ok && !warned) {
      let near = false;
      try { near = isNearFull(); } catch { near = false; }
      if (near) { warned = true; onNearFull(); }
    }
    return ok;
  };
  return {
    save() { pending = true; if (timer) timers.clearTimeout(timer); timer = timers.setTimeout(run, delay); },
    flush() { if (timer) { timers.clearTimeout(timer); timer = null; } return run(); },
    get pending() { return pending; },
  };
}
