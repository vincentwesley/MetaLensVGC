// League codes for the Teambuilder's draft mode, checked on the server (v1.24.0).
// The codes live only in the Cloudflare Pages setting LEAGUE_CODES (a secret): never in this repo, the site's files or
// the tests. Format: one `league-id=CODE` pair per league, separated by commas, semicolons or new lines, for example
// `league-1=<code>`. Spaces in a code are ignored and capitals don't matter, so a code can't contain , ; or =.

/** A code the way it is compared: spaces dropped, capitals. Must match normCode in public/js/lib/draft.js (tested). */
export const normCode = (code) => String(code ?? '').replace(/\s+/g, '').toUpperCase();

/** Longest code a request may send; longer ones are never a match. */
export const MAX_CODE = 64;

const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/i;

/** The setting's text as [{ id, code }], skipping any pair that isn't `id=code`. */
export function parseLeagueCodes(raw) {
  const out = [];
  for (const part of String(raw ?? '').split(/[\n\r,;]+/)) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const id = part.slice(0, i).trim();
    const code = normCode(part.slice(i + 1));
    if (ID_RE.test(id) && code && code.length <= MAX_CODE) out.push({ id, code });
  }
  return out;
}

const digest = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

/**
 * The id of the league a typed code opens, or null. Every configured code is compared, and each comparison looks at
 * every byte of a SHA-256 digest, so the time taken doesn't hint at how close a guess was.
 */
export async function matchLeagueCode(code, list) {
  const typed = normCode(code);
  if (!typed || typed.length > MAX_CODE || !Array.isArray(list) || !list.length) return null;
  const a = await digest(typed);
  let found = null;
  for (const entry of list) {
    const b = await digest(entry.code);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    if (diff === 0 && found === null) found = entry.id;
  }
  return found;
}
