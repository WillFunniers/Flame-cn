'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { createTempContext } = require('../temp-dir');

const temp = createTempContext(test);

test('creates two sync temp directories', () => {
  const first = temp.makeTempDir('flame-favicon-fixture-');
  const second = temp.makeTempDir('flame-favicon-fixture-');
  assert.notEqual(first, second);
});

test('creates one async temp directory', async () => {
  const dir = await temp.makeTempDirAsync('flame-wallpaper-fixture-');
  assert.ok(dir);
});
