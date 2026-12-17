'use strict';

const test = require('node:test');

const { createTempContext } = require('../temp-dir');

const temp = createTempContext(test);

test('creates one directory and then fails on a second creation', () => {
  temp.makeTempDir('flame-favicon-partial-');
  temp.makeTempDir('not-an-allowed-prefix-');
});
