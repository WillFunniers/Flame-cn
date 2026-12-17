'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const { createTempContext } = require('../temp-dir');

const temp = createTempContext(test);

test('creates a directory then changes the working directory', () => {
  const dir = temp.makeTempDir('flame-favicon-relative-');
  assert.ok(path.isAbsolute(dir));
  process.chdir(path.dirname(dir));
  assert.ok(path.isAbsolute(dir));
});
