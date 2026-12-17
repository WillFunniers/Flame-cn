'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { put } = require('../cache');
const fixtures = require('./fixtures');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);

let express = null;
let mountFaviconStatic = null;
try {
  express = require('express');
  ({ mountFaviconStatic } = require('../static'));
} catch (err) {
  // Static tests run in CI/dev after npm install; core tests remain dependency-free.
}

function get(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function makeApp(cacheDir, uploadsDir) {
  const app = express();
  mountFaviconStatic(app, { dir: cacheDir });
  app.use('/uploads', express.static(uploadsDir));
  // Equivalent to api.js errorHandler for static 404s.
  app.use((err, req, res, next) => {
    res.status(err && err.status ? err.status : 500).type('text/plain').send('Not Found');
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: server.address().port };
}

async function tempDirs() {
  const root = await temp.makeTempDirAsync('flame-favicon-static-');
  const cacheDir = path.join(root, 'favicons');
  const uploadsDir = path.join(root, 'uploads');
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.mkdir(uploadsDir, { recursive: true });
  await fs.writeFile(path.join(uploadsDir, 'manual.png'), fixtures.PNG_1X1);
  return { root, cacheDir, uploadsDir };
}

const skip = !express ? 'express is not installed; run after npm install' : false;

test('serves a cached favicon with strict headers', { skip }, async () => {
  const dirs = await tempDirs();
  const item = await put(fixtures.PNG_1X1, { dir: dirs.cacheDir });
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const res = await get(port, `/uploads/favicons/${item.hash}.png`);
    assert.equal(res.status, 200);
    assert.equal(res.body.length, fixtures.PNG_1X1.length);
    assert.equal(res.headers['content-type'], 'image/png');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.match(res.headers['cache-control'], /immutable/);
    assert.match(res.headers['content-security-policy'], /default-src 'none'/);
    assert.equal(res.headers['cross-origin-resource-policy'], 'same-origin');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('missing favicon returns 404, not SPA index.html 200', { skip }, async () => {
  const dirs = await tempDirs();
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const hash = 'a'.repeat(64);
    const res = await get(port, `/uploads/favicons/${hash}.png`);
    assert.equal(res.status, 404);
    assert.notEqual(res.headers['content-type'], 'text/html');
    assert.equal(res.body.toString(), 'Not Found');
    assert.equal(res.body.toString().includes(dirs.root), false);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('rejects traversal, encoded traversal, nested paths and .tmp', { skip }, async () => {
  const dirs = await tempDirs();
  await fs.mkdir(path.join(dirs.cacheDir, '.tmp'), { recursive: true });
  await fs.writeFile(path.join(dirs.cacheDir, '.tmp', 'x.part'), 'x');
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const hash = 'b'.repeat(64);
    for (const raw of [
      `/uploads/favicons/../../data/db.sqlite`,
      `/uploads/favicons/..%2f..%2fdata%2fdb.sqlite`,
      `/uploads/favicons/%2e%2e%2f%2e%2e%2fdata%2fdb.sqlite`,
      `/uploads/favicons/sub/${hash}.png`,
      `/uploads/favicons/.tmp/x.part`,
      `/uploads/favicons/${hash}.webp`,
    ]) {
      const res = await get(port, raw);
      assert.equal(res.status, 404, raw);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('rejects a symlink even if it points at a valid image', { skip }, async () => {
  const dirs = await tempDirs();
  const hash = 'c'.repeat(64);
  const outside = path.join(dirs.root, 'outside.png');
  await fs.writeFile(outside, fixtures.PNG_1X1);
  await fs.symlink(outside, path.join(dirs.cacheDir, `${hash}.png`));
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const res = await get(port, `/uploads/favicons/${hash}.png`);
    assert.equal(res.status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('existing generic /uploads manual file still works', { skip }, async () => {
  const dirs = await tempDirs();
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const res = await get(port, '/uploads/manual.png');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/png');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('rejects a symlinked cache root', { skip }, async () => {
  const dirs = await tempDirs();
  const realCache = await temp.makeTempDirAsync('flame-favicon-real-');
  await fs.rmdir(dirs.cacheDir);
  await fs.symlink(realCache, dirs.cacheDir);
  const hash = 'd'.repeat(64);
  await fs.writeFile(path.join(realCache, `${hash}.png`), fixtures.PNG_1X1);
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const res = await get(port, `/uploads/favicons/${hash}.png`);
    assert.equal(res.status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('serves ICO and JPEG with the correct content types', { skip }, async () => {
  const dirs = await tempDirs();
  const ico = await put(fixtures.ICO_1X1, { dir: dirs.cacheDir });
  const jpg = await put(fixtures.JPEG_1X1, { dir: dirs.cacheDir });
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const icoRes = await get(port, `/uploads/favicons/${ico.hash}.ico`);
    assert.equal(icoRes.status, 200);
    assert.match(icoRes.headers['content-type'], /image\/(x-icon|vnd\.microsoft\.icon)/);
    const jpgRes = await get(port, `/uploads/favicons/${jpg.hash}.jpg`);
    assert.equal(jpgRes.status, 200);
    assert.equal(jpgRes.headers['content-type'], 'image/jpeg');
  } finally {
    await new Promise((r) => server.close(r));
  }
});


test('encoded aliases of the favicons namespace cannot bypass the guard', { skip }, async () => {
  const dirs = await tempDirs();
  const item = await put(fixtures.PNG_1X1, { dir: dirs.cacheDir });
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    const canonical = `/uploads/favicons/${item.hash}.png`;
    const ok = await get(port, canonical);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');

    for (const raw of [
      `/uploads/%66avicons/${item.hash}.png`,
      `/uploads/favicons%2F${item.hash}.png`,
      `/uploads//favicons/${item.hash}.png`,
      `/uploads/./favicons/${item.hash}.png`,
      `/uploads/foo/../favicons/${item.hash}.png`,
      `/uploads/favicons%2F.tmp%2Fx.part`,
      `/uploads/FAVICONS/${item.hash}.png`,
    ]) {
      const res = await get(port, raw);
      assert.equal(res.status, 404, raw);
      assert.ok(res.body.length < 512, raw); // never the image payload
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('encoded alias cannot read a symlink target outside the cache', { skip }, async () => {
  const dirs = await tempDirs();
  const hash = 'e'.repeat(64);
  const outside = path.join(dirs.root, 'outside-secret.png');
  await fs.writeFile(outside, Buffer.from('SECRET-CONTENT'));
  await fs.symlink(outside, path.join(dirs.cacheDir, `${hash}.png`));
  const { server, port } = await makeApp(dirs.cacheDir, dirs.uploadsDir);
  try {
    for (const raw of [
      `/uploads/%66avicons/${hash}.png`,
      `/uploads/favicons%2F${hash}.png`,
      `/uploads//favicons/${hash}.png`,
    ]) {
      const res = await get(port, raw);
      assert.equal(res.status, 404, raw);
      assert.equal(res.body.toString().includes('SECRET-CONTENT'), false, raw);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('duplicate-slash alias cannot bypass guard when cache is under generic uploads', { skip }, async () => {
  const express = require('express');
  const root = await temp.makeTempDirAsync('flame-favicon-prod-layout-');
  const uploads = path.join(root, 'uploads');
  const cache = path.join(uploads, 'favicons');
  await fs.mkdir(cache, { recursive: true });
  await fs.mkdir(path.join(uploads, 'manual'), { recursive: true });
  const hash = 'f'.repeat(64);
  const secret = path.join(root, 'secret.txt');
  await fs.writeFile(secret, 'SECRET-CONTENT');
  await fs.symlink(secret, path.join(cache, `${hash}.png`));

  const app = express();
  mountFaviconStatic(app, { dir: cache });
  app.use('/uploads', express.static(uploads));
  app.use((err, req, res, next) => res.status(404).send('Not Found'));
  const server = http.createServer(app);
  const port = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
  try {
    for (const raw of [
      `/uploads/favicons/${hash}.png`,
      `/uploads//favicons/${hash}.png`,
      `/uploads///favicons/${hash}.png`,
      `/uploads/favicons//${hash}.png`,
    ]) {
      const res = await get(port, raw);
      assert.equal(res.status, 404, raw);
      assert.equal(res.body.toString().includes('SECRET-CONTENT'), false, raw);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('public static after the favicon gate cannot traverse into public assets', { skip }, async () => {
  const root = await temp.makeTempDirAsync('flame-favicon-public-order-');
  const cache = path.join(root, 'favicons');
  const publicDir = path.join(root, 'public');
  await fs.mkdir(cache, { recursive: true });
  await fs.mkdir(publicDir, { recursive: true });
  await fs.writeFile(path.join(publicDir, 'index.html'), 'PUBLIC-INDEX');

  const app = express();
  mountFaviconStatic(app, { dir: cache });
  app.use(express.static(publicDir, { redirect: false }));
  const server = http.createServer(app);
  const port = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
  try {
    const normal = await get(port, '/index.html');
    assert.equal(normal.status, 200);
    assert.equal(normal.body.toString(), 'PUBLIC-INDEX');

    const traversal = await get(port, '/uploads/favicons/%2e%2e%2f%2e%2e%2findex.html');
    assert.equal(traversal.status, 404);
    assert.equal(traversal.body.toString().includes('PUBLIC-INDEX'), false);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
