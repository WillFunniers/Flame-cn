'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createRateLimiter,
  createSemaphore,
  tokenHash,
  requestKey,
} = require('../rate-limit');
const { addressKey } = require('../ip');

test('fixed-window limiter allows 10 then denies with retryAfter', () => {
  let now = 1000;
  const limiter = createRateLimiter({ windowMs: 60000, max: 10, now: () => now });
  for (let i = 0; i < 10; i += 1) {
    assert.equal(limiter.check('k').allowed, true, String(i));
  }
  const denied = limiter.check('k');
  assert.equal(denied.allowed, false);
  assert.ok(denied.retryAfter >= 1);
  now += 60001;
  assert.equal(limiter.check('k').allowed, true);
});

test('limiter keeps buckets separate and prunes expired', () => {
  let now = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => now });
  assert.equal(limiter.check('a').allowed, true);
  assert.equal(limiter.check('b').allowed, true);
  assert.equal(limiter.check('a').allowed, false);
  now += 1001;
  assert.equal(limiter.check('a').allowed, true);
});

test('semaphore enforces hard concurrency and releases', () => {
  const sem = createSemaphore(2);
  assert.equal(sem.tryAcquire(), true);
  assert.equal(sem.tryAcquire(), true);
  assert.equal(sem.tryAcquire(), false);
  sem.release();
  assert.equal(sem.tryAcquire(), true);
  assert.equal(sem.active, 2);
});

test('token hash and request key never expose the raw token or XFF', () => {
  const token = 'Bearer super-secret-token';
  const hash = tokenHash(token);
  assert.equal(hash.length, 16);
  assert.equal(hash.includes('secret'), false);

  const req = {
    socket: { remoteAddress: '2001:4860:4860:1234::1' },
    headers: { 'authorization-flame': token, 'x-forwarded-for': '1.2.3.4' },
  };
  const key = requestKey(req);
  assert.equal(key, '2001:4860:4860:1234');
  assert.equal(key.includes('secret'), false);
  assert.equal(key.includes('1.2.3.4'), false);
});

test('rotating Authorization-Flame cannot bypass the per-IP limit', () => {
  const limiter = createRateLimiter({ max: 2, windowMs: 60000 });
  const keys = new Set();
  for (let i = 0; i < 5; i += 1) {
    const req = {
      socket: { remoteAddress: '127.0.0.1' },
      headers: { 'authorization-flame': `Bearer forged-${i}` },
    };
    keys.add(requestKey(req));
    const result = limiter.check(requestKey(req));
    assert.equal(result.allowed, i < 2, `request ${i}`);
  }
  assert.equal(keys.size, 1);
});

test('Express rate-limit middleware returns 429 and Retry-After after the limit', () => {
  const { faviconRateLimit } = require('../../../middleware/faviconRateLimit');
  const middleware = faviconRateLimit({ max: 1, windowMs: 60000 });
  const req = {
    socket: { remoteAddress: '127.0.0.1' },
    headers: { 'authorization-flame': 'Bearer test-token' },
  };
  const makeRes = () => {
    const state = { headers: {}, statusCode: 0, body: null };
    return {
      state,
      setHeader(name, value) { state.headers[name] = value; },
      status(code) { state.statusCode = code; return this; },
      json(body) { state.body = body; return this; },
    };
  };
  let nextCalls = 0;
  const firstRes = makeRes();
  middleware(req, firstRes, () => { nextCalls += 1; });
  assert.equal(nextCalls, 1);
  assert.equal(firstRes.state.statusCode, 0);

  const secondRes = makeRes();
  middleware(req, secondRes, () => { nextCalls += 1; });
  assert.equal(nextCalls, 1);
  assert.equal(secondRes.state.statusCode, 429);
  assert.ok(Number(secondRes.state.headers['Retry-After']) >= 1);
  assert.equal(secondRes.state.body.code, 'RATE_LIMITED');
});

test('IPv4-mapped clients do not share one rate-limit bucket', () => {
  assert.equal(addressKey('::ffff:8.8.8.8'), '8.8.8.8');
  assert.equal(addressKey('::ffff:1.1.1.1'), '1.1.1.1');
  assert.equal(addressKey('::ffff:127.0.0.1'), '127.0.0.1');
  assert.notEqual(addressKey('::ffff:8.8.8.8'), addressKey('::ffff:1.1.1.1'));
  assert.equal(addressKey('2001:4860:4860:1234:5678::1'), '2001:4860:4860:1234');
});
