'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFaviconHtml, parseManifestIcons, parseSizes } = require('../html');

test('parses icon, shortcut icon, apple-touch and manifest with base', () => {
  const html = `<!doctype html><html><head>
    <base href="https://cdn.example.org/assets/">
    <LINK REL="shortcut icon" HREF="/i.ico" sizes="16x16 32x32" type="image/x-icon">
    <link rel='apple-touch-icon-precomposed' href='touch.png'>
    <link rel="apple-touch-icon" href="https://img.example.org/t.png" sizes="180x180">
    <link rel="manifest" href="/site.webmanifest">
  </head></html>`;
  const parsed = parseFaviconHtml(html, 'https://www.example.org/page');
  assert.equal(parsed.baseUrl, 'https://cdn.example.org/assets/');
  assert.equal(parsed.manifestUrl, 'https://cdn.example.org/site.webmanifest');
  assert.equal(parsed.icons.length, 3);
  assert.deepEqual(parsed.icons.map((i) => i.source), ['html-icon', 'html-apple', 'html-apple']);
  assert.equal(parsed.icons[0].url, 'https://cdn.example.org/i.ico');
  assert.equal(parsed.icons[1].url, 'https://cdn.example.org/assets/touch.png');
  assert.equal(parsed.icons[2].url, 'https://img.example.org/t.png');
});

test('resolves protocol-relative and relative URLs, drops query/hash', () => {
  const html = `
    <link rel="icon" href="//cdn.example.org/i.png?v=1#x">
    <link rel="icon" href="i.png?x=2">
  `;
  const parsed = parseFaviconHtml(html, 'https://www.example.org/dir/page');
  assert.deepEqual(parsed.icons.map((i) => i.url), [
    'https://cdn.example.org/i.png',
    'https://www.example.org/dir/i.png',
  ]);
});

test('skips scripts, comments, data URLs and invalid hrefs', () => {
  const html = `
    <script>const fake = '<link rel="icon" href="/evil.png">';</script>
    <!-- <link rel="icon" href="/comment.png"> -->
    <style>/* <link rel=icon href=/style.png> */</style>
    <link rel="icon" href="data:image/png;base64,xxx">
    <link rel="icon" href="javascript:alert(1)">
    <link rel="icon" href="">
    <link rel="icon" href="/ok.png">
  `;
  const parsed = parseFaviconHtml(html, 'https://www.example.org/');
  assert.deepEqual(parsed.icons.map((i) => i.url), ['https://www.example.org/ok.png']);
});

test('handles unquoted attributes and HTML entities', () => {
  const html = '<link rel=icon href=/i.png?a=1&amp;b=2 sizes=32x32>';
  const parsed = parseFaviconHtml(html, 'https://www.example.org/');
  assert.equal(parsed.icons.length, 1);
  assert.equal(parsed.icons[0].url, 'https://www.example.org/i.png');
  assert.deepEqual(parsed.icons[0].sizes, [{ any: false, w: 32, h: 32 }]);
});

test('sizes parser handles any, lists and malformed values', () => {
  assert.deepEqual(parseSizes('any'), [{ any: true, w: null, h: null }]);
  assert.deepEqual(parseSizes('16x16 32x32'), [
    { any: false, w: 16, h: 16 },
    { any: false, w: 32, h: 32 },
  ]);
  assert.deepEqual(parseSizes('nonsense'), []);
});

test('manifest icons resolve against manifest URL and skip monochrome/data', () => {
  const icons = parseManifestIcons({
    icons: [
      { src: 'i192.png', sizes: '192x192', type: 'image/png' },
      { src: '../icons/i512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      { src: 'mono.png', purpose: 'monochrome' },
      { src: 'data:image/png;base64,xxx' },
      { src: 'bad', sizes: 'nope' },
    ],
  }, 'https://cdn.example.org/assets/manifest.json');
  assert.equal(icons.length, 3);
  assert.equal(icons[0].url, 'https://cdn.example.org/assets/i192.png');
  assert.equal(icons[1].url, 'https://cdn.example.org/icons/i512.png');
  assert.equal(icons[2].url, 'https://cdn.example.org/assets/bad');
});
