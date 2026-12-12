// Reads a Pokémon Showdown data module (data/*.ts, data/mods/*/*.ts, data/text/*.ts) as plain data, WITHOUT running it.
// The files are `export const X: Type = { ...object literal... };`. Data properties (strings, numbers, booleans, null,
// arrays, nested objects) are kept; function-valued properties (methods, `function`, arrows) are skipped, because the
// teambuilder only needs data. Anything else the parser does not understand is skipped and reported in `skipped`.

const PUNCT = new Set(['{', '}', '[', ']', '(', ')', ':', ',', ';', '.', '=', '?', '<', '>', '!', '+', '-', '*', '%', '&', '|', '^', '~']);
const REGEX_PREV = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', 'return', '+', '-', '*', '%', '<', '>', '~', '^', 'typeof']);

export function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  const prevSig = () => {
    const t = toks[toks.length - 1];
    return t ? (t.t === 'p' || t.t === 'id' ? t.v : '#') : '(';
  };
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') {
          const e = src[j + 1];
          const map = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '`': '`', '0': '\0' };
          if (e === 'u') { s += String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16)); j += 6; continue; }
          s += map[e] ?? e;
          j += 2;
          continue;
        }
        s += src[j++];
      }
      toks.push({ t: 's', v: s });
      i = j + 1;
      continue;
    }
    if (c === '`') {
      // template literal: plain ones are strings; ones with ${...} are marked as expressions
      let j = i + 1;
      let s = '';
      let expr = false;
      while (j < n && src[j] !== '`') {
        if (src[j] === '\\') { s += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') {
          expr = true;
          let d = 1;
          j += 2;
          while (j < n && d) {
            if (src[j] === '{') d++;
            else if (src[j] === '}') d--;
            else if (src[j] === '"' || src[j] === "'") { const q = src[j]; j++; while (j < n && src[j] !== q) { if (src[j] === '\\') j++; j++; } }
            j++;
          }
          continue;
        }
        s += src[j++];
      }
      toks.push(expr ? { t: 'x', v: s } : { t: 's', v: s });
      i = j + 1;
      continue;
    }
    if (c === '/' && REGEX_PREV.has(prevSig())) {
      let j = i + 1;
      let cls = false;
      while (j < n) {
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '[') cls = true;
        else if (d === ']') cls = false;
        else if (d === '/' && !cls) break;
        else if (d === '\n') break;
        j++;
      }
      j++;
      while (j < n && /[a-z]/i.test(src[j])) j++;
      toks.push({ t: 'x', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
      let j = i;
      while (j < n && /[0-9a-fA-FxX._eE]/.test(src[j])) {
        if ((src[j] === 'e' || src[j] === 'E') && (src[j + 1] === '-' || src[j + 1] === '+')) j++;
        j++;
      }
      toks.push({ t: 'n', v: Number(src.slice(i, j).replace(/_/g, '')) });
      i = j;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '=' && src[i + 1] === '>') { toks.push({ t: 'p', v: '=>' }); i += 2; continue; }
    if (c === '.' && src[i + 1] === '.' && src[i + 2] === '.') { toks.push({ t: 'p', v: '...' }); i += 3; continue; }
    if (PUNCT.has(c)) { toks.push({ t: 'p', v: c }); i++; continue; }
    i++; // anything else (e.g. '@', '#') is not data
  }
  return toks;
}

const OPEN = { '{': '}', '[': ']', '(': ')' };

export function parseDataModule(src, exportName) {
  const toks = tokenize(src);
  const skipped = [];
  let p = 0;
  const peek = (k = 0) => toks[p + k];
  const isP = (tok, v) => tok && tok.t === 'p' && tok.v === v;

  // skip a balanced group starting at the current open token
  const skipGroup = () => {
    const open = peek().v;
    const stack = [OPEN[open]];
    p++;
    while (p < toks.length && stack.length) {
      const t = toks[p++];
      if (t.t !== 'p') continue;
      if (OPEN[t.v]) stack.push(OPEN[t.v]);
      else if (t.v === stack[stack.length - 1]) stack.pop();
    }
  };
  // skip an expression up to the next ',' or closing bracket at this depth
  const skipExpr = () => {
    while (p < toks.length) {
      const t = peek();
      if (t.t === 'p' && (t.v === ',' || t.v === '}' || t.v === ']' || t.v === ')')) return;
      if (t.t === 'p' && OPEN[t.v]) { skipGroup(); continue; }
      p++;
    }
  };
  // skip a function body after its parameter list: optional return type, then a block
  const skipFnBody = () => {
    while (p < toks.length && !isP(peek(), '{')) p++;
    if (isP(peek(), '{')) skipGroup();
  };

  const FN = Symbol('fn');
  function parseValue(path) {
    const t = peek();
    if (!t) return undefined;
    if (isP(t, '{')) return parseObject(path);
    if (isP(t, '[')) return parseArray(path);
    if (t.t === 's') { p++; return t.v; }
    if (t.t === 'n') { p++; return t.v; }
    if (isP(t, '-') && peek(1)?.t === 'n') { p += 2; return -peek(-1).v; }
    if (t.t === 'id') {
      if (t.v === 'function' || (t.v === 'async' && peek(1)?.v === 'function')) {
        while (p < toks.length && !isP(peek(), '(')) p++;
        skipGroup();
        skipFnBody();
        return FN;
      }
      if (isP(peek(1), '=>')) { p += 2; if (isP(peek(), '{')) skipGroup(); else skipExpr(); return FN; }
      const simple = { true: true, false: false, null: null, undefined };
      const next = peek(1);
      const ends = !next || (next.t === 'p' && [',', '}', ']'].includes(next.v));
      if (t.v in simple && ends) { p++; return simple[t.v]; }
    }
    if (isP(t, '(')) {
      // arrow function `( ... ) => ...` or a parenthesised expression
      const save = p;
      skipGroup();
      if (isP(peek(), ':')) { while (p < toks.length && !isP(peek(), '=>') && !isP(peek(), ',') && !isP(peek(), '}')) p++; }
      if (isP(peek(), '=>')) { p++; if (isP(peek(), '{')) skipGroup(); else skipExpr(); return FN; }
      p = save;
    }
    skipped.push(path);
    skipExpr();
    return FN;
  }
  function parseArray(path) {
    p++;
    const out = [];
    while (p < toks.length && !isP(peek(), ']')) {
      const v = parseValue(`${path}[${out.length}]`);
      if (v !== FN) out.push(v);
      if (isP(peek(), ',')) p++;
    }
    p++;
    return out;
  }
  function parseObject(path) {
    p++;
    const out = {};
    while (p < toks.length && !isP(peek(), '}')) {
      let t = peek();
      if (isP(t, '...')) { skipped.push(`${path}...`); p++; skipExpr(); if (isP(peek(), ',')) p++; continue; }
      // getters / async methods
      if (t.t === 'id' && ['get', 'set', 'async'].includes(t.v) && peek(1) && (peek(1).t === 'id' || peek(1).t === 's') && isP(peek(2), '(')) { p++; t = peek(); }
      let key;
      if (t.t === 'id' || t.t === 's' || t.t === 'n') { key = String(t.v); p++; }
      else if (isP(t, '[')) { skipGroup(); key = null; }
      else { p++; continue; }
      if (isP(peek(), '?')) p++; // optional marker in types
      if (isP(peek(), '(')) { skipGroup(); skipFnBody(); if (isP(peek(), ',')) p++; continue; }
      if (isP(peek(), ':')) {
        p++;
        const v = parseValue(`${path}.${key}`);
        if (key !== null && v !== FN) out[key] = v;
      } else if (key !== null) {
        skipped.push(`${path}.${key}`); // shorthand property: not data
      }
      if (isP(peek(), ',')) p++;
    }
    p++;
    return out;
  }

  // find `export const <exportName>` ... `=`
  for (; p < toks.length; p++) {
    if (toks[p].t === 'id' && toks[p].v === 'export' && toks[p + 1]?.v === 'const' && toks[p + 2]?.v === exportName) break;
  }
  if (p >= toks.length) throw new Error(`export const ${exportName} not found`);
  while (p < toks.length && !isP(peek(), '=')) p++;
  p++;
  const data = parseValue(exportName);
  return { data, skipped };
}
