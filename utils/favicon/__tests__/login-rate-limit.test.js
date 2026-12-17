'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loginRateLimit } = require('../../../middleware/loginRateLimit');

function run(limiter, remoteAddress = '127.0.0.1') {
  return new Promise((resolve) => {
    const req = { socket: { remoteAddress }, headers: {} };
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body, headers: this.headers }); },
    };
    limiter(req, res, () => resolve({ status: 200, body: null, headers: res.headers }));
  });
}

test('login limiter returns 429 with Retry-After after the limit', async () => {
  const limiter = loginRateLimit({ limiter: require('../rate-limit').createRateLimiter({ max: 2, windowMs: 60000 }) });
  assert.equal((await run(limiter)).status, 200);
  assert.equal((await run(limiter)).status, 200);
  const third = await run(limiter);
  assert.equal(third.status, 429);
  assert.equal(third.body.code, 'RATE_LIMITED');
  assert.ok(Number(third.headers['Retry-After']) >= 1);
});

test('login limiter keys by IP only', async () => {
  const limiter = loginRateLimit({ limiter: require('../rate-limit').createRateLimiter({ max: 1, windowMs: 60000 }) });
  assert.equal((await run(limiter, '127.0.0.1')).status, 200);
  assert.equal((await run(limiter, '127.0.0.2')).status, 200);
  assert.equal((await run(limiter, '127.0.0.1')).status, 429);
});
