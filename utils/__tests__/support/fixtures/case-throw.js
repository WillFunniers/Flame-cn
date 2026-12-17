'use strict';

const test = require('node:test');

const { createTempContext } = require('../temp-dir');

const temp = createTempContext(test);

test('creates a directory then throws', () => {
  temp.makeTempDir('flame-favicon-throw-');
  throw new Error('intentional throw');
});
