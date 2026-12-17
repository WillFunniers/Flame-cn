'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { faviconRateLimit } = require('../../../middleware/faviconRateLimit');
const { faviconConcurrency } = require('../../../middleware/faviconConcurrency');
const { createSemaphore } = require('../rate-limit');

function listen(app) {
  const server = http.createServer(app);
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    server,
    port: server.address().port,
  })));
}
function close(server) {
  return new Promise((resolve) => server.close(resolve));
}
function post(port, path, body = {}, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1',
      port,
      method: 'POST',
      path,
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length, ...headers },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(Buffer.concat(chunks).toString()); } catch (_) { /* ignore */ }
        resolve({ status: res.statusCode, body: json, headers: res.headers });
      });
    });
    req.on('error', reject);
    req.end(data);
  });
}

test('rate-limit middleware is per-IP and ignores token rotation', async () => {
  const app = express();
  const middleware = faviconRateLimit({ max: 2, windowMs: 60000 });
  app.post('/x', middleware, (req, res) => res.json({ ok: true }));
  const { server, port } = await listen(app);
  try {
    const a = await post(port, '/x', {}, { 'Authorization-Flame': 'Bearer one' });
    const b = await post(port, '/x', {}, { 'Authorization-Flame': 'Bearer two' });
    const c = await post(port, '/x', {}, { 'Authorization-Flame': 'Bearer three' });
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(c.status, 429);
    assert.equal(c.body.code, 'RATE_LIMITED');
    assert.ok(Number(c.headers['retry-after']) >= 1);
  } finally {
    await close(server);
  }
});

test('concurrency middleware caps active work and releases after finish', async () => {
  const app = express();
  const semaphore = createSemaphore(1);
  app.post('/x', faviconConcurrency({ semaphore }), async (req, res) => {
    await new Promise((r) => setTimeout(r, 100));
    res.json({ ok: true });
  });
  const { server, port } = await listen(app);
  try {
    const first = post(port, '/x');
    await new Promise((r) => setTimeout(r, 10));
    const second = await post(port, '/x');
    assert.equal(second.status, 503);
    assert.equal(second.body.code, 'SERVER_BUSY');
    assert.equal((await first).status, 200);
    await new Promise((r) => setTimeout(r, 10));
    const third = await post(port, '/x');
    assert.equal(third.status, 200);
  } finally {
    await close(server);
  }
});

test('concurrency middleware releases after an error response', async () => {
  const app = express();
  const semaphore = createSemaphore(1);
  app.post('/x', faviconConcurrency({ semaphore }), (req, res) => {
    res.status(500).json({ error: 'boom' });
  });
  app.use((err, req, res, next) => res.status(500).json({ error: 'error' }));
  const { server, port } = await listen(app);
  try {
    const first = await post(port, '/x');
    assert.equal(first.status, 500);
    await new Promise((r) => setTimeout(r, 10));
    const second = await post(port, '/x');
    assert.equal(second.status, 500);
  } finally {
    await close(server);
  }
});
