'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { downloadIcon } = require('../download');
const { createHttpClient } = require('../http');
const { assertPublicAddress } = require('../ip');
const fixtures = require('./fixtures');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}
function close(server) {
  return new Promise((resolve) => server.close(resolve));
}
function clientFor(port) {
  return createHttpClient({
    testMode: true,
    allowedPorts: [port],
    assertAddress: (address) => {
      if (address === '127.0.0.1') return { allowed: true, family: 4, address };
      return assertPublicAddress(address);
    },
    lookup: async () => [{ address: '127.0.0.1', family: 4 }],
  });
}

test('downloads, validates and caches a real image response', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' }); // deliberately wrong
    res.end(fixtures.PNG_1X1);
  });
  const port = await listen(server);
  const dir = await temp.makeTempDirAsync('flame-favicon-download-');
  try {
    const result = await downloadIcon(`http://public.example.org:${port}/i.png`, {
      client: clientFor(port),
      cacheDir: dir,
    });
    assert.equal(result.format, 'png');
    assert.equal(result.width, 1);
    assert.match(result.icon, /^favicons\/[a-f0-9]{64}\.png$/);
    assert.equal((await fs.stat(path.join(dir, result.hash + '.png'))).size, fixtures.PNG_1X1.length);
  } finally {
    await close(server);
  }
});

test('rejects non-image content and non-200 responses without leaving cache files', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/html') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(fixtures.HTML);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/html' });
    res.end('missing');
  });
  const port = await listen(server);
  const dir = await temp.makeTempDirAsync('flame-favicon-download-');
  try {
    const client = clientFor(port);
    await assert.rejects(
      downloadIcon(`http://public.example.org:${port}/html`, { client, cacheDir: dir }),
      (err) => err.code === 'UNSUPPORTED_FORMAT'
    );
    await assert.rejects(
      downloadIcon(`http://public.example.org:${port}/missing`, { client, cacheDir: dir }),
      (err) => err.code === 'UPSTREAM_ERROR'
    );
    const files = await fs.readdir(dir).catch(() => []);
    assert.deepEqual(files, []);
  } finally {
    await close(server);
  }
});

test('rejects when the download semaphore is full', async () => {
  const server = http.createServer((req, res) => {
    setTimeout(() => { res.writeHead(200); res.end(fixtures.PNG_1X1); }, 100);
  });
  const port = await listen(server);
  const dir = await temp.makeTempDirAsync('flame-favicon-download-');
  const { createSemaphore } = require('../rate-limit');
  const semaphore = createSemaphore(1);
  try {
    const first = downloadIcon(`http://public.example.org:${port}/one`, {
      client: clientFor(port), cacheDir: dir, semaphore,
    });
    await new Promise((r) => setTimeout(r, 10));
    await assert.rejects(
      downloadIcon(`http://public.example.org:${port}/two`, {
        client: clientFor(port), cacheDir: dir, semaphore,
      }),
      (err) => err.code === 'SERVER_BUSY' && err.statusCode === 503
    );
    await first;
  } finally {
    await close(server);
  }
});
