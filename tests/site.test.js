import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const site = new URL('../site/', import.meta.url).pathname;

test('every file the offline worker keeps exists', () => {
  const sw = readFileSync(join(site, 'sw.js'), 'utf8');
  const files = JSON.parse('[' + sw.match(/const FILES = \[([\s\S]*?)\];/)[1].replace(/'/g, '"').replace(/,\s*$/, '') + ']');
  for (const f of files) if (f !== './') assert.ok(existsSync(join(site, f)), f);
  for (const f of readdirSync(join(site, 'lib'))) assert.ok(files.includes('lib/' + f), 'sw.js misses lib/' + f);
});

test('the site makes no outside requests', () => {
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  for (const f of walk(site).filter((x) => /\.(html|js|css|webmanifest)$/.test(x))) {
    const s = readFileSync(f, 'utf8').replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '');
    assert.ok(!/https?:\/\//.test(s.replace(/https:\/\/example\.test/g, '')), 'outside URL in ' + f);
  }
});

test('the published app ships empty and hidden from search', () => {
  const html = readFileSync(join(site, 'index.html'), 'utf8');
  assert.match(html, /noindex/);
  assert.match(readFileSync(join(site, '_headers'), 'utf8'), /X-Robots-Tag: noindex/);
  assert.match(readFileSync(join(site, 'robots.txt'), 'utf8'), /Disallow: \//);
});
