'use strict';

const test = require('node:test');

const { createTempContext } = require('../temp-dir');

const temp = createTempContext(test);

test('creates a directory and stays alive for the SIGKILL probe', async () => {
  const dir = temp.makeTempDir('flame-favicon-sigkill-');
  process.stdout.write('DIR:' + dir + '\n');
  await new Promise((resolve) => setTimeout(resolve, 60000));
});
