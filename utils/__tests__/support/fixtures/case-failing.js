'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { createTempContext } = require('../temp-dir');

const temp = createTempContext(test);

test('creates a directory then fails an assertion', () => {
  temp.makeTempDir('flame-favicon-failing-');
  assert.fail('intentional assertion failure');
});
