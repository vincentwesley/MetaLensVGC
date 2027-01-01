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

/** The raw saved text, or null when missing or blocked. Never throws. */
export function rawOf(storage, key) {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}

/**
 * Two tabs saved the same list of teams without seeing each other's save (a page brought back by the Back button, or a
 * phone that paused a tab): put both together so neither tab's teams are lost. `seen` is the list this tab last read or
 * wrote, `mine` what it holds now, `theirs` what is saved. A team changed in one tab is taken from there; changed in
 * both, the later one stays and the other is kept as a copy (`copyOf` makes it). A team deleted in one tab goes, unless
 * the other tab changed it since. Pure; the lists passed in are not changed.
 */
export function mergeDocs(seen, mine, theirs, copyOf) {
  const byId = (list) => new Map(list.filter((d) => d && d.id != null).map((d) => [d.id, d]));
  const [s, m, t] = [byId(seen), byId(mine), byId(theirs)];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = [];
  for (const d of mine) {
    const was = s.get(d?.id), other = t.get(d?.id);
    if (d?.id == null) out.push(d);
    else if (!other) { if (!was || !same(d, was)) out.push(d); } // deleted there: gone, unless changed here
    else if (same(d, other) || (was && same(other, was))) out.push(d);
    else if (was && same(d, was)) out.push(other);
    else {
      const [keep, copy] = (other.updated || 0) > (d.updated || 0) ? [other, d] : [d, other];
      out.push(keep, copyOf(copy));
    }
  }
  for (const d of theirs) {
    if (d?.id == null) { if (!mine.some((x) => same(x, d))) out.push(d); continue; }
    if (!m.has(d.id) && !(s.has(d.id) && same(d, s.get(d.id)))) out.push(d); // new there, or changed there after a delete here
  }
  return out;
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
 * hidden or closed). write() returns false on failure; the changes then stay pending (tried again by the next save()
 * or flush()) and onError runs once per failure streak. After a write that
 * worked, isNearFull() is asked and onNearFull runs once per saver (storage almost full, saves may fail soon).
 * onFirstWrite runs once, after the saver's first write that worked (tools ask the browser to keep their data then).
 */
export function makeSaver(write, { delay = 150, onError = () => {}, isNearFull = () => false, onNearFull = () => {}, onFirstWrite = () => {}, timers = globalThis } = {}) {
  let timer = null, pending = false, failing = false, warned = false, wrote = false;
  const run = () => {
    timer = null;
    if (!pending) return true;
    pending = false;
    const ok = write();
    // A failed write stays pending: this tab still holds changes no tab has saved, so flush() on leaving tries again
    // (the room may be free by then) and another tab's save is never taken over them.
    if (!ok) pending = true;
    if (!ok && !failing) onError();
    failing = !ok;
    if (ok && !wrote) { wrote = true; try { onFirstWrite(); } catch { /* best effort */ } }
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

/** Where askToKeep notes when it last asked (not part of any saved teams or board). */
export const KEEP_KEY = 'metalens.persist.v1';
/** Ask again after this long: browsers grant persistence more readily to sites people keep using. */
export const KEEP_RETRY_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Ask the browser to keep this site's saved data (navigator.storage.persist()), so it isn't cleared when the device is
 * low on space or the browser tidies up sites. Without it, browsers may evict localStorage, teams and draft boards
 * included. Asks at most once per KEEP_RETRY_MS (Firefox shows its own permission prompt; Chrome and Safari decide
 * quietly). Shows nothing: a "no" is normal, and the full / failed save warnings still cover saving itself.
 * Resolves to 'kept' | 'denied' | 'asked-recently' | 'unsupported' | 'error'. Never throws.
 */
export async function askToKeep(manager, storage, now = Date.now()) {
  try {
    if (!manager || typeof manager.persist !== 'function') return 'unsupported';
    if (typeof manager.persisted === 'function' && await manager.persisted()) return 'kept';
    const last = readJSON(storage, KEEP_KEY);
    if (last && typeof last.asked === 'number' && now - last.asked < KEEP_RETRY_MS && now >= last.asked) return 'asked-recently';
    const ok = await manager.persist();
    writeJSON(storage, KEEP_KEY, { asked: now, granted: !!ok });
    return ok ? 'kept' : 'denied';
  } catch { return 'error'; }
}

/** Where weekNote remembers when it last warned, per tool (not part of any saved teams or board). */
export const WEEK_KEY = 'metalens.weeknote.v1';

/**
 * Safari, and every browser on an iPhone or iPad, deletes what a site saved once 7 days of use pass without a tap on
 * that site (webkit.org/tracking-prevention: "7-Day Cap on All Script-Writeable Storage"). Being granted persistence does
 * not stop it; a site opened from the Home Screen is exempt. True where that applies. Never throws.
 */
export function clearsAfterAWeek(win) {
  try {
    if (!win.CSS.supports('hanging-punctuation', 'first')) return false; // WebKit only
    return win.navigator.standalone !== true && !win.matchMedia('(display-mode: standalone)').matches;
  } catch { return false; }
}

/** Should the warning about it show now? At most once per KEEP_RETRY_MS for each tool ('teams' | 'board'). Never throws. */
export function weekNote(win, storage, tool, now = Date.now()) {
  if (!clearsAfterAWeek(win)) return false;
  const seen = readJSON(storage, WEEK_KEY);
  const last = seen && typeof seen === 'object' ? seen[tool] : null;
  if (typeof last === 'number' && now >= last && now - last < KEEP_RETRY_MS) return false;
  return writeJSON(storage, WEEK_KEY, { ...(seen && typeof seen === 'object' ? seen : {}), [tool]: now });
}
