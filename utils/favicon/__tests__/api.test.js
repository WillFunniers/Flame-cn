'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { FaviconError, CODES } = require('../errors');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);
const tmp = temp.makeTempDir('flame-favicon-api-');
const originalCwd = process.cwd();
process.chdir(tmp);
fs.mkdirSync(path.join(tmp, 'data', 'uploads'), { recursive: true });
process.env.SECRET = 'api-test-secret';
process.env.NODE_ENV = 'test';

const bookmark = {
  id: 7,
  name: 'Example',
  url: 'https://www.example.org/',
  categoryId: 1,
  icon: 'book-open-outline',
  isPublic: 1,
  orderId: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};
let updateCalls = 0;
let discoveryMode = 'normal';
let abortedDiscovery = false;
const fakeBookmarkModel = {
  async findByPk() { return { ...bookmark }; },
  async update(values, options) {
    updateCalls += 1;
    assert.deepEqual(options.where.id, 7);
    bookmark.icon = values.icon;
    return [1];
  },
};
const icon = `favicons/${'a'.repeat(64)}.png`;
const fakeDiscovery = {
  discoverFavicon: async (url, opts = {}) => {
    if (discoveryMode === 'busy') {
      throw new FaviconError(CODES.SERVER_BUSY, 'DNS resolver is busy', { statusCode: 503 });
    }
    if (discoveryMode === 'abort') {
      return new Promise((resolve, reject) => {
        if (opts.signal) {
          opts.signal.addEventListener('abort', () => {
            abortedDiscovery = true;
            reject(new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted'));
          }, { once: true });
        }
      });
    }
    return {
      icon,
      format: 'png',
      bytes: 68,
      width: 1,
      height: 1,
      cached: false,
    };
  },
};

function stub(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
    children: [],
    paths: [path.dirname(resolved)],
  };
}

stub('../../../models/Bookmark', fakeBookmarkModel);
stub('../discovery', fakeDiscovery);

const api = require('../../../api');

function token() {
  return jwt.sign({ app: 'flame' }, process.env.SECRET);
}
function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}
function close(server) {
  return new Promise((resolve) => server.close(resolve));
}
function request(port, method, url, body, auth = true, authToken = token()) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path: url,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
        ...(auth ? { 'Authorization-Flame': `Bearer ${authToken}` } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        let json = null;
        try { json = JSON.parse(text); } catch (_) { /* text */ }
        resolve({ status: res.statusCode, headers: res.headers, body: json, text });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

let server;
let port;
test.before(async () => {
  server = http.createServer(api);
  port = await listen(server);
});
test.after(async () => {
  try {
    await close(server);
  } finally {
    try {
      process.chdir(originalCwd);
    } finally {
      temp.cleanup();
    }
  }
});

test('resolve API requires auth', async () => {
  const res = await request(port, 'POST', '/api/favicons/resolve', { url: 'https://www.example.org/' }, false);
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'UNAUTHORIZED');
});

test('invalid and expired tokens are rejected with UNAUTHORIZED', async () => {
  const invalid = await request(port, 'POST', '/api/favicons/resolve', { url: 'https://www.example.org/' }, true, 'not-a-token');
  assert.equal(invalid.status, 401);
  assert.equal(invalid.body.code, 'UNAUTHORIZED');
  const expired = jwt.sign({ app: 'flame', exp: Math.floor(Date.now() / 1000) - 10 }, process.env.SECRET);
  const expiredRes = await request(port, 'POST', '/api/favicons/resolve', { url: 'https://www.example.org/' }, true, expired);
  assert.equal(expiredRes.status, 401);
  assert.equal(expiredRes.body.code, 'UNAUTHORIZED');
});

test('resolve API returns only local icon metadata', async () => {
  const res = await request(port, 'POST', '/api/favicons/resolve', { url: 'https://www.example.org/' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data, {
    icon,
    format: 'png',
    bytes: 68,
    width: 1,
    height: 1,
    cached: false,
  });
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(JSON.stringify(res.body).includes('example.org'), false);
});

test('resolve API rejects missing/invalid body without hitting discovery', async () => {
  const res = await request(port, 'POST', '/api/favicons/resolve', {});
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_BODY');
});

test('refresh API rejects a client-supplied URL', async () => {
  const res = await request(port, 'POST', '/api/bookmarks/7/favicon/refresh', {
    url: 'https://evil.example.org/',
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_BODY');
});

test('refresh API requires auth', async () => {
  const res = await request(port, 'POST', '/api/bookmarks/7/favicon/refresh', { force: false }, false);
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'UNAUTHORIZED');
});

test('refresh API protects a manual icon until force is explicitly true', async () => {
  bookmark.icon = 'book-open-outline';
  const denied = await request(port, 'POST', '/api/bookmarks/7/favicon/refresh', { force: false });
  assert.equal(denied.status, 409);
  assert.equal(denied.body.code, 'ICON_MANUAL_PROTECTED');
  assert.deepEqual(denied.body.details, { requiresForce: true });
  assert.equal(updateCalls, 0);

  const before = updateCalls;
  const forced = await request(port, 'POST', '/api/bookmarks/7/favicon/refresh', { force: true });
  assert.equal(forced.status, 200);
  assert.equal(forced.body.data.icon, icon);
  assert.equal(forced.body.meta.previousIcon, 'book-open-outline');
  assert.equal(forced.body.meta.changed, true);
  assert.equal(updateCalls, before + 1);
  assert.equal(forced.body.meta.sourceUrl, undefined);
  assert.equal(forced.body.meta.contentType, undefined);
});


test('DNS SERVER_BUSY maps to HTTP 503 with Retry-After', async () => {
  discoveryMode = 'busy';
  const res = await request(port, 'POST', '/api/favicons/resolve', { url: 'https://www.example.org/' });
  discoveryMode = 'normal';
  assert.equal(res.status, 503);
  assert.equal(res.body.code, 'SERVER_BUSY');
  assert.equal(res.headers['retry-after'], '2');
});

test('client disconnect aborts discovery before the concurrency slot is reused', async () => {
  discoveryMode = 'abort';
  abortedDiscovery = false;
  await new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'POST', path: '/api/favicons/resolve',
      headers: {
        'Content-Type': 'application/json',
        'Authorization-Flame': `Bearer ${token()}`,
      },
    }, () => resolve());
    req.on('error', () => resolve());
    req.end(JSON.stringify({ url: 'https://www.example.org/' }));
    setTimeout(() => req.destroy(), 50);
  });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(abortedDiscovery, true);
  discoveryMode = 'normal';
  const next = await request(port, 'POST', '/api/favicons/resolve', { url: 'https://www.example.org/' });
  assert.equal(next.status, 200);
});

test('refresh API refreshes an auto icon without force and returns changed metadata', async () => {
  bookmark.icon = `favicons/${'b'.repeat(64)}.ico`;
  const res = await request(port, 'POST', '/api/bookmarks/7/favicon/refresh', {});
  assert.equal(res.status, 200);
  assert.equal(res.body.data.icon, icon);
  assert.equal(res.body.meta.changed, true);
});
