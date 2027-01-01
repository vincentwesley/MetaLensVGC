// The card LinkedIn, X and chats draw when the site's link is shared (Inbox 672, 2 Jan 2027): it had no picture and no
// description. A wide picture at an absolute https address on the live site, its size, and a large card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const png = readFileSync(new URL('../public/img/social-card.png', import.meta.url));
const tag = (p) => new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)">`).exec(html)?.[1];

test('the picture is a 1200 x 630 PNG and small', () => {
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 150_000);
});

test('the page names it, with its size, a title, a description and a large card', () => {
  assert.equal(tag('og:image'), 'https://metalensvgc.pages.dev/img/social-card.png');
  assert.equal(tag('og:image:width'), '1200');
  assert.equal(tag('og:image:height'), '630');
  assert.ok(tag('og:image:alt')?.length > 20);
  assert.equal(tag('og:url'), 'https://metalensvgc.pages.dev/');
  assert.ok(tag('og:title')?.startsWith('MetaLens VGC'));
  assert.ok(tag('og:description')?.length > 40);
  assert.equal(tag('twitter:card'), 'summary_large_image');
  assert.match(html, /<link rel="canonical" href="https:\/\/metalensvgc\.pages\.dev\/">/);
});
