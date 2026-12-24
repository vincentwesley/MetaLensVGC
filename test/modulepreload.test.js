import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { startModules, withList } from '../scripts/modulepreload.mjs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('the modulepreload list in index.html is current (npm run preload-list)', () => assert.equal(withList(html), html));

test('the list holds real files, main.js first, and every section', () => {
  const files = startModules();
  assert.equal(files[0], 'js/main.js');
  assert.ok(files.includes('js/sections/usage.js') && files.includes('js/sections/deepdive.js') && files.includes('js/lib/aggregate.js'));
  for (const f of files) assert.ok(existsSync(new URL(`../public/${f}`, import.meta.url)), f);
  assert.ok(!files.some((f) => f.startsWith('js/tools/')), 'the Teambuilder loads only when it is opened');
});

test('saved look settings apply before the stylesheets, so they never wait for them', () => {
  assert.ok(html.indexOf('js/prefs-init.js') < html.indexOf('rel="stylesheet"'));
});
