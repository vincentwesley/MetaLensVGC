import test from 'node:test';
import assert from 'node:assert/strict';

// js/data.js with a stand-in fetch: one request per file however often it is asked for, a failure is asked again, and
// the requests js/prefs-init.js started early are used once.
const calls = [];
let answer = () => ({ ok: true, status: 200, json: async () => ({ teams: [] }) });
globalThis.fetch = async (path) => { calls.push(path); return answer(path); };
globalThis.__metalensEarly = { 'data/manifest.json': Promise.resolve({ ok: true, status: 200, json: async () => ({ regs: ['early'] }) }) };
const data = await import('../public/js/data.js');

test('a request started before the module loaded is used, and only once', async () => {
  assert.deepEqual(await data.loadManifest(), { regs: ['early'] });
  assert.equal(calls.length, 0);
  assert.equal(globalThis.__metalensEarly['data/manifest.json'], undefined);
});

test('asking twice while a file loads makes one request', async () => {
  const [a, b] = await Promise.all([data.loadTeamsFile('M-D'), data.loadTeamsFile('M-D')]);
  assert.equal(a, b);
  assert.equal(calls.filter((p) => p.includes('teams-M-D')).length, 1);
});

test('a failed file is asked for again next time', async () => {
  const ok = answer;
  answer = () => ({ ok: false, status: 503 });
  await assert.rejects(data.loadTeambuilder(), /HTTP 503/);
  answer = ok;
  assert.deepEqual(await data.loadTeambuilder(), { teams: [] });
});
