'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const fixtures = require('../../favicon/__tests__/fixtures');
const { saveWallpaper } = require('../store');
const { serveWallpaper } = require('../static');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);

function get(port, rawPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: rawPath }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

test('serves magic-correct wallpaper and hides missing/invalid files', async () => {
  const dir = await temp.makeTempDirAsync('flame-wallpaper-static-');
  await saveWallpaper(fixtures.JPEG_1X1, dir);
  const app = express();
  app.get('/uploads/wallpaper.png', (req, res) => serveWallpaper(req, res, { dir }));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const res = await get(port, '/uploads/wallpaper.png?v=1');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/jpeg');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.body.equals(fixtures.JPEG_1X1), true);
    await fs.unlink(path.join(dir, 'wallpaper.png'));
    assert.equal((await get(port, '/uploads/wallpaper.png')).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
