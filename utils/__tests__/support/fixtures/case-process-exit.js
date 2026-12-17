'use strict';

const test = require('node:test');

const { createTempContext } = require('../temp-dir');

const temp = createTempContext(test);

test('creates a directory then exits the process', () => {
  temp.makeTempDir('flame-favicon-process-exit-');
  process.exit(0);
});
