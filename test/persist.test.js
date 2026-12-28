import test from 'node:test';
import assert from 'node:assert/strict';
import { readJSON, writeJSON, withDefaults, makeSaver, keepUnreadable, storageUsed, nearFull, NEAR_FULL, askToKeep, KEEP_KEY, KEEP_RETRY_MS, mergeDocs, rawOf, clearsAfterAWeek, weekNote, WEEK_KEY } from '../public/js/lib/persist.js';

const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
const blocked = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); } };

test('readJSON / writeJSON never throw: missing, corrupt, full and blocked storage', () => {
  const s = memStore();
  assert.equal(readJSON(s, 'k'), null);
  assert.equal(writeJSON(s, 'k', { a: 1 }), true);
  assert.deepEqual(readJSON(s, 'k'), { a: 1 });
  s.setItem('bad', '{not json');
  assert.equal(readJSON(s, 'bad'), null);
  assert.equal(writeJSON(full, 'k', 1), false);
  assert.equal(readJSON(blocked, 'k'), null);
  assert.equal(writeJSON(blocked, 'k', 1), false);
  assert.equal(readJSON(undefined, 'k'), null);
});

test('withDefaults: an old save gains new fields, wrong types fall back, extra fields stay', () => {
  const d = { v: 1, list: [], ui: { sort: 'use', chips: [] }, n: 3 };
  assert.deepEqual(withDefaults(d, null), d);
  const old = { v: 1, list: 'oops', ui: { sort: 'name' }, n: '7', extra: true };
  const out = withDefaults(d, old);
  assert.deepEqual(out.list, []);
  assert.deepEqual(out.ui, { sort: 'name', chips: [] });
  assert.equal(out.n, 3);
  assert.equal(out.extra, true);
  out.ui.chips.push(1);
  assert.deepEqual(d.ui.chips, []); // defaults are never shared
});

test('makeSaver: debounces, flush writes at once, reports a failure streak once', () => {
  const t = { q: [], setTimeout(fn) { this.q.push(fn); return this.q.length; }, clearTimeout(id) { this.q[id - 1] = null; } };
  let writes = 0, ok = true, errors = 0;
  const s = makeSaver(() => { writes++; return ok; }, { timers: t, onError: () => errors++ });
  s.save(); s.save(); s.save();
  assert.equal(s.pending, true);
  t.q.filter(Boolean).forEach((fn) => fn());
  assert.equal(writes, 1);
  assert.equal(s.pending, false);
  assert.equal(s.flush(), true); // nothing pending: no write
  assert.equal(writes, 1);
  s.save();
  assert.equal(s.flush(), true); // page hidden: write now
  assert.equal(writes, 2);
  ok = false;
  s.save(); s.flush(); s.save(); s.flush();
  assert.equal(errors, 1);
  ok = true;
  s.save(); s.flush(); ok = false; s.save(); s.flush();
  assert.equal(errors, 2);
});

test('makeSaver: a failed write stays pending, so leaving the page tries again', () => {
  const t = { q: [], setTimeout(fn) { this.q.push(fn); return this.q.length; }, clearTimeout(id) { this.q[id - 1] = null; } };
  let writes = 0, ok = false, errors = 0;
  const s = makeSaver(() => { writes++; return ok; }, { timers: t, onError: () => errors++ });
  s.save();
  t.q.filter(Boolean).forEach((fn) => fn()); // storage full: the write fails
  assert.equal(writes, 1);
  assert.equal(errors, 1);
  assert.equal(s.pending, true); // unsaved changes: another tab's save must not be taken over them
  ok = true; // room freed (say, in another tab), then the page is closed with no new change
  assert.equal(s.flush(), true);
  assert.equal(writes, 2);
  assert.equal(s.pending, false);
  assert.equal(s.flush(), true); // nothing left: no write
  assert.equal(writes, 2);
});

test('keepUnreadable copies a save aside once, before it can be written over', () => {
  const m = new Map();
  const s = {
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
  };
  assert.equal(keepUnreadable(s, 'tb'), null); // nothing saved: nothing to keep
  s.setItem('tb', '{not json');
  assert.equal(keepUnreadable(s, 'tb', 111), 'tb.unreadable-111');
  assert.equal(m.get('tb.unreadable-111'), '{not json');
  assert.equal(keepUnreadable(s, 'tb', 222), 'tb.unreadable-111'); // same content: no second copy
  assert.equal(m.size, 2);
  s.setItem('tb', '{"v":2}');
  assert.equal(keepUnreadable(s, 'tb', 333), 'tb.unreadable-333');
  assert.equal(keepUnreadable(full, 'tb'), null);
  assert.equal(keepUnreadable(blocked, 'tb'), null);
  assert.equal(keepUnreadable(undefined, 'tb'), null);
});

test('storageUsed / nearFull count keys and values, and never throw', () => {
  const m = new Map([['ab', 'xyz'], ['k', '1234']]);
  const s = { getItem: (k) => (m.has(k) ? m.get(k) : null), get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null };
  assert.equal(storageUsed(s), 2 + 3 + 1 + 4);
  assert.equal(nearFull(s, 10), true);
  assert.equal(nearFull(s, 11), false);
  assert.equal(nearFull(s), false);
  assert.ok(NEAR_FULL > 1_000_000 && NEAR_FULL < 5_000_000);
  assert.equal(storageUsed(undefined), 0);
  assert.equal(storageUsed({ get length() { throw new Error('SecurityError'); } }), 0);
});

test('makeSaver warns once when storage is almost full, only after a write that worked', () => {
  const t = { q: [], setTimeout(fn) { this.q.push(fn); return this.q.length; }, clearTimeout(id) { this.q[id - 1] = null; } };
  let ok = false, near = true, warned = 0, errors = 0;
  const s = makeSaver(() => ok, { timers: t, onError: () => errors++, isNearFull: () => near, onNearFull: () => warned++ });
  s.save(); s.flush();
  assert.equal(warned, 0); // a failed write is reported as an error, not as "almost full"
  assert.equal(errors, 1);
  ok = true;
  s.save(); s.flush(); s.save(); s.flush();
  assert.equal(warned, 1); // once, however many saves follow
  const s2 = makeSaver(() => true, { timers: t, isNearFull: () => { throw new Error('x'); }, onNearFull: () => warned++ });
  s2.save(); assert.equal(s2.flush(), true); // a check that throws never breaks saving
  assert.equal(warned, 1);
});

test('makeSaver: onFirstWrite runs once, after the first write that worked', () => {
  const timers = { setTimeout: (fn) => { timers.fn = fn; return 1; }, clearTimeout: () => {} };
  let ok = false; let first = 0;
  const saver = makeSaver(() => ok, { timers, onFirstWrite: () => { first++; } });
  saver.save(); saver.flush();
  assert.equal(first, 0, 'a failed write is not a first write');
  ok = true;
  saver.save(); saver.flush();
  saver.save(); saver.flush();
  assert.equal(first, 1);
  const boom = makeSaver(() => true, { timers, onFirstWrite: () => { throw new Error('x'); } });
  boom.save();
  assert.equal(boom.flush(), true, 'a throwing callback never breaks saving');
});

test('askToKeep: asks once, remembers the answer, retries after 30 days, never throws', async () => {
  const s = memStore();
  const calls = [];
  const mgr = (granted, already = false) => ({ persist: async () => { calls.push('persist'); return granted; }, persisted: async () => already });
  assert.equal(await askToKeep(undefined, s), 'unsupported');
  assert.equal(await askToKeep({}, s), 'unsupported');
  assert.equal(await askToKeep(mgr(true, true), s, 1000), 'kept');
  assert.equal(calls.length, 0, 'already persisted: nothing asked');
  assert.equal(await askToKeep(mgr(false), s, 1000), 'denied');
  assert.deepEqual(readJSON(s, KEEP_KEY), { asked: 1000, granted: false });
  assert.equal(await askToKeep(mgr(false), s, 1000 + KEEP_RETRY_MS - 1), 'asked-recently');
  assert.equal(calls.length, 1);
  assert.equal(await askToKeep(mgr(true), s, 1000 + KEEP_RETRY_MS), 'kept');
  assert.equal(calls.length, 2);
  assert.equal(await askToKeep({ persist: async () => { throw new Error('nope'); } }, memStore()), 'error');
  assert.equal(await askToKeep(mgr(true), blocked), 'kept', 'blocked storage: still asks, just cannot note it');
  // The saved teams and board keys are never touched.
  assert.deepEqual([...s.m.keys()], [KEEP_KEY]);
});

test('rawOf: the saved text, null when missing or blocked', () => {
  const s = memStore();
  assert.equal(rawOf(s, 'k'), null);
  s.setItem('k', '{"a":1}');
  assert.equal(rawOf(s, 'k'), '{"a":1}');
  assert.equal(rawOf(blocked, 'k'), null);
});

test('mergeDocs: an out-of-date tab never wipes teams another tab made, changed or kept', () => {
  const d = (id, updated = 1, sets = [], name = id) => ({ id, name, sets, updated });
  const copyOf = (x) => ({ ...x, id: `${x.id}-copy` });
  const ids = (l) => l.map((x) => x.id);
  const seen = [d('a'), d('b')];
  // made there; made here; both
  assert.deepEqual(ids(mergeDocs(seen, seen, [...seen, d('c')], copyOf)), ['a', 'b', 'c']);
  assert.deepEqual(ids(mergeDocs(seen, [...seen, d('mine')], [...seen, d('theirs')], copyOf)), ['a', 'b', 'mine', 'theirs']);
  // changed there only, here only
  assert.deepEqual(mergeDocs(seen, seen, [d('a', 5, ['x']), d('b')], copyOf)[0], d('a', 5, ['x']));
  assert.deepEqual(mergeDocs(seen, [d('a', 5, ['x']), d('b')], seen, copyOf)[0], d('a', 5, ['x']));
  // changed in both: the later one stays, the other is kept as a copy
  const both = mergeDocs(seen, [d('a', 7, ['here']), d('b')], [d('a', 9, ['there']), d('b')], copyOf);
  assert.deepEqual(both, [d('a', 9, ['there']), { ...d('a', 7, ['here']), id: 'a-copy' }, d('b')]);
  // the same change in both is one team
  assert.deepEqual(ids(mergeDocs(seen, [d('a', 7), d('b')], [d('a', 7), d('b')], copyOf)), ['a', 'b']);
  // deleted there: gone, unless changed here since
  assert.deepEqual(ids(mergeDocs(seen, seen, [d('b')], copyOf)), ['b']);
  assert.deepEqual(ids(mergeDocs(seen, [d('a', 5), d('b')], [d('b')], copyOf)), ['a', 'b']);
  // deleted here: gone, unless changed there since
  assert.deepEqual(ids(mergeDocs(seen, [d('b')], seen, copyOf)), ['b']);
  assert.deepEqual(ids(mergeDocs(seen, [d('b')], [d('a', 5), d('b')], copyOf)), ['b', 'a']);
  // nothing known before (first save): both lists stay; entries without an id are never dropped or doubled
  assert.deepEqual(ids(mergeDocs([], [d('x')], [d('y')], copyOf)), ['x', 'y']);
  assert.equal(mergeDocs([], [{ odd: 1 }], [{ odd: 1 }, { odd: 2 }], copyOf).length, 2);
});

test('weekNote: only in WebKit outside the Home Screen, once per 30 days for each tool', () => {
  const win = (o = {}) => ({ CSS: { supports: (p) => p === 'hanging-punctuation' && o.webkit !== false }, navigator: { standalone: o.home }, matchMedia: () => ({ matches: !!o.app }) });
  assert.equal(clearsAfterAWeek(win()), true);
  assert.equal(clearsAfterAWeek(win({ webkit: false })), false);
  assert.equal(clearsAfterAWeek(win({ home: true })), false, 'opened from an iPhone Home Screen');
  assert.equal(clearsAfterAWeek(win({ app: true })), false, 'opened from the Dock');
  assert.equal(clearsAfterAWeek({}), false);
  const s = memStore();
  assert.equal(weekNote(win({ webkit: false }), s, 'teams', 1000), false);
  assert.equal(s.m.size, 0);
  assert.equal(weekNote(win(), s, 'teams', 1000), true);
  assert.equal(weekNote(win(), s, 'teams', 2000), false);
  assert.equal(weekNote(win(), s, 'board', 2000), true, 'the board has its own turn');
  assert.deepEqual(readJSON(s, WEEK_KEY), { teams: 1000, board: 2000 });
  assert.equal(weekNote(win(), s, 'teams', 1000 + KEEP_RETRY_MS), true);
  assert.equal(weekNote(win(), full, 'teams', 1000), false, 'cannot remember: stay quiet rather than warn on every save');
});
