import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { onRequest } from '../functions/api/league-code.js';
import { parseLeagueCodes, matchLeagueCode, normCode as serverNorm } from '../functions/_lib/league-code.js';
import { normCode as clientNorm } from '../public/js/lib/draft.js';

// Codes here are made up on every run; no real league code is in this repo.
const made = () => `Q${randomBytes(6).toString('hex').toUpperCase()}`;

const post = (body, headers = {}) => new Request('https://example.test/api/league-code', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

const call = async (request, env) => {
  const res = await onRequest({ request, env });
  return { status: res.status, body: await res.json(), res };
};

test('server and page compare codes the same way', () => {
  for (const c of [' Ab C1 ', 'abc\t1', 'ÄBC', '', null, undefined, 42]) assert.equal(serverNorm(c), clientNorm(c), String(c));
});

test('parseLeagueCodes: id=code pairs by comma, semicolon or line; bad pairs skipped', () => {
  const a = made();
  const b = made();
  assert.deepEqual(parseLeagueCodes(`league-1=${a.toLowerCase()}`), [{ id: 'league-1', code: a }]);
  assert.deepEqual(parseLeagueCodes(` league-1 = ${a} ,league-2=${b}\n`), [{ id: 'league-1', code: a }, { id: 'league-2', code: b }]);
  assert.deepEqual(parseLeagueCodes(`league-1=${a};league-2=${b}`).map((x) => x.id), ['league-1', 'league-2']);
  assert.deepEqual(parseLeagueCodes(`${a}\n=${b}\nbad id=${a}\nleague-3=\nleague-4=${'X'.repeat(65)}`), []);
  for (const v of [undefined, null, '', '   ']) assert.deepEqual(parseLeagueCodes(v), []);
});

test('matchLeagueCode: exact code after spaces and capitals, nothing else', async () => {
  const a = made();
  const list = parseLeagueCodes(`league-1=${a}, league-2=${made()}`);
  assert.equal(await matchLeagueCode(a, list), 'league-1');
  assert.equal(await matchLeagueCode(` ${a.toLowerCase().slice(0, 4)} ${a.slice(4)}`, list), 'league-1');
  for (const c of [a.slice(0, -1), `${a}0`, '', null, 'X'.repeat(65)]) assert.equal(await matchLeagueCode(c, list), null, String(c));
  assert.equal(await matchLeagueCode(a, []), null);
});

test('POST /api/league-code: the right code gives the league id, others 404', async () => {
  const a = made();
  const env = { LEAGUE_CODES: `league-1=${a}` };
  const ok = await call(post({ code: a.toLowerCase() }), env);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { id: 'league-1' });
  assert.equal(ok.res.headers.get('Cache-Control'), 'no-store');
  assert.equal(ok.res.headers.get('X-Content-Type-Options'), 'nosniff');
  const no = await call(post({ code: `${a}X` }), env);
  assert.equal(no.status, 404);
  assert.equal(JSON.stringify(no.body).includes(a), false, 'the answer never echoes a code');
});

test('POST /api/league-code: no setting yet means 503, not a wrong-code answer', async () => {
  for (const env of [{}, { LEAGUE_CODES: '' }, { LEAGUE_CODES: 'nonsense' }, undefined]) {
    assert.equal((await call(post({ code: made() }), env)).status, 503);
  }
});

test('POST /api/league-code: refuses other methods, other sites, other types and bad bodies', async () => {
  const env = { LEAGUE_CODES: `league-1=${made()}` };
  const get = await onRequest({ request: new Request('https://example.test/api/league-code'), env });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('Allow'), 'POST');
  assert.equal((await call(post({ code: 'A' }, { 'Sec-Fetch-Site': 'cross-site' }), env)).status, 403);
  assert.equal((await call(post({ code: 'A' }, { 'Sec-Fetch-Site': 'same-site' }), env)).status, 403);
  assert.equal((await call(post({ code: 'A' }, { 'Content-Type': 'text/plain' }), env)).status, 415);
  assert.equal((await call(post('{not json'), env)).status, 400);
  assert.equal((await call(post({ code: 5 }), env)).status, 400);
  assert.equal((await call(post({}), env)).status, 400);
  assert.equal((await call(post({ code: 'A'.repeat(400) }), env)).status, 413);
  // No Sec-Fetch-Site (older browsers, curl): still checked normally.
  const r = new Request('https://example.test/api/league-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"code":"nope"}' });
  assert.equal((await call(r, env)).status, 404);
});
