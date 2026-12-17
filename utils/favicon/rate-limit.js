'use strict';

const crypto = require('node:crypto');
const { addressKey } = require('./ip');

function tokenHash(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 16);
}

/**
 * Small in-memory fixed-window limiter. The future favicon route will pass
 * `socket.remoteAddress` (IPv6 /64) as the key; X-Forwarded-For and the
 * attacker-rotatable Authorization header are not read.
 */
function createRateLimiter(options = {}) {
  const windowMs = options.windowMs || 60 * 1000;
  const max = options.max || 10;
  const maxEntries = options.maxEntries || 10000;
  const now = options.now || Date.now;
  const buckets = new Map();

  function prune(current) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= current) buckets.delete(key);
    }
    // Bound memory if an attacker rotates keys.
    if (buckets.size > maxEntries) {
      const overflow = buckets.size - maxEntries;
      let removed = 0;
      for (const key of buckets.keys()) {
        buckets.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  function check(key) {
    const current = now();
    const id = String(key || 'unknown');
    let bucket = buckets.get(id);
    if (!bucket || bucket.resetAt <= current) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(id, bucket);
    }
    bucket.count += 1;
    prune(current);
    const allowed = bucket.count <= max;
    return {
      allowed,
      remaining: Math.max(0, max - bucket.count),
      retryAfter: allowed ? 0 : Math.max(1, Math.ceil((bucket.resetAt - current) / 1000)),
    };
  }

  function reset() {
    buckets.clear();
  }

  return { check, reset, windowMs, max };
}

/**
 * Per-process concurrency gate. The future route should reject with
 * SERVER_BUSY rather than queue unbounded work.
 */
function createSemaphore(max = 4) {
  const limit = Math.max(1, Number(max) || 1);
  let active = 0;
  function tryAcquire() {
    if (active >= limit) return false;
    active += 1;
    return true;
  }
  function release() {
    if (active > 0) active -= 1;
  }
  return {
    tryAcquire,
    release,
    get active() { return active; },
    limit,
  };
}

function requestKey(req) {
  // IP-only by design: Authorization-Flame is a bearer credential and an
  // attacker can rotate it freely. Token-based keys would let a single IP
  // bypass the limiter; auth remains a separate gate.
  return req && req.socket && req.socket.remoteAddress
    ? addressKey(req.socket.remoteAddress)
    : 'unknown';
}

module.exports = {
  tokenHash,
  createRateLimiter,
  createSemaphore,
  requestKey,
};
