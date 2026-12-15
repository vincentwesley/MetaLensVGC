import test from 'node:test';
import assert from 'node:assert/strict';
import { readJSON, writeJSON, withDefaults, makeSaver, keepUnreadable } from '../public/js/lib/persist.js';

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
