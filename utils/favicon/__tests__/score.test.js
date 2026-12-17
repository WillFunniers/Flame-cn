'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { rankCandidates, scoreCandidate } = require('../score');

const c = (url, source, sizes = [], type = '') => ({ url, source, sizes, type });

test('Bilibili-style primary ICO beats a larger apple-touch image', () => {
  const ranked = rankCandidates([
    c('https://cdn.example.org/512.png', 'html-apple', [{ any: false, w: 512, h: 512 }], 'image/png'),
    c('https://cdn.example.org/favicon.ico', 'html-icon', [{ any: false, w: 32, h: 32 }], 'image/x-icon'),
  ]);
  assert.equal(ranked[0].url, 'https://cdn.example.org/favicon.ico');
});

test('manifest 192 can beat a tiny 16px HTML icon', () => {
  const ranked = rankCandidates([
    c('https://www.example.org/favicon.ico', 'html-icon', [{ any: false, w: 16, h: 16 }]),
    c('https://www.example.org/i192.png', 'manifest', [{ any: false, w: 192, h: 192 }], 'image/png'),
  ]);
  assert.equal(ranked[0].url, 'https://www.example.org/i192.png');
});

test('unsupported declared types never enter the ranked list', () => {
  const ranked = rankCandidates([
    c('https://www.example.org/i.svg', 'html-icon', [], 'image/svg+xml'),
    c('https://www.example.org/i.webp', 'html-icon', [], 'image/webp'),
    c('https://www.example.org/i.png', 'html-icon', [], 'image/png'),
  ]);
  assert.deepEqual(ranked.map((x) => x.url), ['https://www.example.org/i.png']);
});

test('deduplicates candidates by URL and respects max', () => {
  const ranked = rankCandidates([
    c('https://www.example.org/i.png', 'html-icon', [], 'image/png'),
    c('https://www.example.org/i.png', 'probe', [], ''),
    c('https://www.example.org/j.png', 'probe', [], ''),
  ], { max: 1 });
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].url, 'https://www.example.org/i.png');
});

test('scores are finite and deterministic', () => {
  const a = c('https://www.example.org/i.png', 'html-icon', [{ any: false, w: 64, h: 64 }], 'image/png');
  assert.equal(scoreCandidate(a), scoreCandidate(a));
  assert.ok(Number.isFinite(scoreCandidate(a)));
});
