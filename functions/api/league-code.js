// POST /api/league-code with {"code": "..."}: 200 {"id": "league-1"} when the code opens a league, 404 when it doesn't.
// Cloudflare Pages runs this as a Pages Function (functions/ sits next to the public/ output folder). The codes come
// from the LEAGUE_CODES secret in the Pages project's settings; see functions/_lib/league-code.js for its format.
import { parseLeagueCodes, matchLeagueCode, MAX_CODE } from '../_lib/league-code.js';

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const reply = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return reply(405, { error: 'method' }, { Allow: 'POST' });
  // Only this site's own pages may ask. Browsers that send no Sec-Fetch-Site still can't post JSON from another
  // site, because that needs a CORS preflight this endpoint never answers.
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin') return reply(403, { error: 'cross_site' });
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return reply(415, { error: 'type' });
  const text = await request.text();
  if (text.length > MAX_CODE * 4 + 64) return reply(413, { error: 'size' });
  let code;
  try { code = JSON.parse(text)?.code; } catch { return reply(400, { error: 'json' }); }
  if (typeof code !== 'string') return reply(400, { error: 'code' });
  const codes = parseLeagueCodes(env?.LEAGUE_CODES);
  if (!codes.length) return reply(503, { error: 'not_set_up' });
  const id = await matchLeagueCode(code, codes);
  return id ? reply(200, { id }) : reply(404, { error: 'no_match' });
}
