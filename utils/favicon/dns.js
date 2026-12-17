'use strict';

const dns = require('node:dns').promises;
const net = require('node:net');
const { CODES, FaviconError, errorCode } = require('./errors');
const { assertPublicAddress, classifyAddress, parseIPv6 } = require('./ip');

const MAX_RAW_ADDRESSES = 64;
const MAX_UNIQUE_ADDRESSES = 32;
const DNS_MAX_IN_FLIGHT = 8;
const DNS_TIMEOUT_MS = 3000;

// Backwards-compatible export used by existing callers/tests. The production
// limit is now the unique-address limit; raw answers have a separate cap.
const MAX_ADDRESSES = MAX_UNIQUE_ADDRESSES;

function withTimeout(promise, ms, code = CODES.TIMEOUT) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new FaviconError(code, 'DNS lookup timed out'));
      }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Independent accounting for underlying getaddrinfo work.
 *
 * A wait timeout does not mean the resolver stopped. Slots are therefore
 * released only when the underlying lookup promise settles; callers may stop
 * waiting earlier (timeout/abort) while the slot remains accounted.
 */
function createDnsWorkLimiter(max = DNS_MAX_IN_FLIGHT) {
  const limit = Math.max(1, Number(max) || 1);
  const stats = {
    started: 0,
    completed: 0,
    failed: 0,
    timedOut: 0,
    cancelledWait: 0,
    active: 0,
    maxActive: 0,
  };

  function tryAcquire() {
    if (stats.active >= limit) return false;
    stats.active += 1;
    stats.started += 1;
    stats.maxActive = Math.max(stats.maxActive, stats.active);
    return true;
  }

  function release(outcome = 'completed') {
    if (stats.active > 0) stats.active -= 1;
    if (outcome === 'failed') stats.failed += 1;
    else stats.completed += 1;
  }

  return {
    limit,
    stats,
    tryAcquire,
    release,
    get active() { return stats.active; },
  };
}

const sharedDnsWorkLimiter = createDnsWorkLimiter();

function abortWait(signal) {
  let remove = () => {};
  const promise = new Promise((_, reject) => {
    if (!signal) return;
    if (signal.aborted) {
      reject(new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted'));
      return;
    }
    const onAbort = () => {
      remove();
      reject(new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    remove = () => signal.removeEventListener('abort', onAbort);
  });
  return { promise, cleanup: () => remove() };
}

/**
 * Resolve a hostname once, validate every raw address, deduplicate only after
 * validation, enforce raw/unique bounds, and choose a single pinned address.
 *
 * Mixed public/private answers are rejected as a whole (fail closed). No
 * address fallback/failover is performed.
 *
 * @param {string} hostname
 * @param {{
 *   lookup?: Function,
 *   timeoutMs?: number,
 *   maxRawAddresses?: number,
 *   maxUniqueAddresses?: number,
 *   maxAddresses?: number,
 *   assertAddress?: Function,
 *   dnsLimiter?: ReturnType<typeof createDnsWorkLimiter>,
 *   signal?: AbortSignal
 * }} [options]
 */
async function resolveAndPin(hostname, options = {}) {
  const lookup = options.lookup || dns.lookup;
  const timeoutMs = options.timeoutMs || DNS_TIMEOUT_MS;
  const maxRawAddresses = options.maxRawAddresses || MAX_RAW_ADDRESSES;
  const maxUniqueAddresses = options.maxUniqueAddresses || options.maxAddresses || MAX_UNIQUE_ADDRESSES;
  const assertAddress = options.assertAddress || assertPublicAddress;
  const limiter = options.dnsLimiter || sharedDnsWorkLimiter;

  const host = String(hostname || '').toLowerCase();
  if (!host) throw new FaviconError(CODES.INVALID_URL, 'URL host is required');
  if (options.signal && options.signal.aborted) {
    throw new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted');
  }

  // IP literals never go through DNS. Validate them directly.
  const literal = classifyAddress(host);
  if (literal.family !== 0) {
    assertAddress(literal.address);
    return {
      hostname: host,
      addresses: [{ address: literal.address, family: literal.family }],
      pinned: { address: literal.address, family: literal.family },
      ipLiteral: true,
    };
  }

  if (!limiter.tryAcquire()) {
    throw new FaviconError(CODES.SERVER_BUSY, 'DNS resolver is busy', { statusCode: 503 });
  }

  const lookupPromise = Promise.resolve().then(() => lookup(host, { all: true, verbatim: true }));
  // This handler is the only place that releases the DNS work slot. It is
  // attached to the underlying lookup, not to withTimeout, so a timeout or
  // client disconnect cannot free the slot while getaddrinfo is still active.
  lookupPromise.then(
    () => limiter.release('completed'),
    () => limiter.release('failed')
  );

  const wait = abortWait(options.signal);
  let answers;
  try {
    const timeoutPromise = withTimeout(lookupPromise, timeoutMs);
    answers = await (options.signal ? Promise.race([timeoutPromise, wait.promise]) : timeoutPromise);
  } catch (err) {
    if (err instanceof FaviconError && err.code === CODES.TIMEOUT) {
      limiter.stats.timedOut += 1;
    } else if (err instanceof FaviconError && err.code === CODES.UPSTREAM_ERROR && options.signal && options.signal.aborted) {
      limiter.stats.cancelledWait += 1;
    }
    if (err instanceof FaviconError) throw err;
    throw new FaviconError(CODES.UPSTREAM_ERROR, 'DNS lookup failed', { causeCode: errorCode(err) });
  } finally {
    wait.cleanup();
  }

  if (!Array.isArray(answers) || answers.length === 0) {
    throw new FaviconError(CODES.UPSTREAM_ERROR, 'DNS returned no addresses');
  }
  if (answers.length > maxRawAddresses) {
    throw new FaviconError(CODES.BLOCKED_TARGET, 'DNS returned too many addresses');
  }

  // Validate every raw answer before deduplication. A malformed or blocked
  // answer anywhere in the set rejects the whole host.
  const unique = [];
  const seen = new Set();
  for (const answer of answers) {
    if (!answer || typeof answer.address !== 'string') {
      throw new FaviconError(CODES.UPSTREAM_ERROR, 'DNS returned an invalid address');
    }
    const address = answer.address;
    if (address !== address.trim()) {
      throw new FaviconError(CODES.UPSTREAM_ERROR, 'DNS returned an invalid address');
    }
    const family = net.isIP(address);
    if (family !== 4 && family !== 6) {
      throw new FaviconError(CODES.UPSTREAM_ERROR, 'DNS returned an invalid address');
    }
    assertAddress(address); // any blocked raw answer rejects the whole host
    // Prefer the embedded IPv4 form as the pin so a mapped-first answer is
    // still IPv4-preferred on IPv4-only networks.
    const mapped = family === 6 ? mappedIPv4(address) : null;
    const normalizedAddress = mapped || address;
    const normalizedFamily = mapped ? 4 : family;
    const key = dedupeKey(normalizedAddress, normalizedFamily);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push({ address: normalizedAddress, family: normalizedFamily });
    }
  }

  if (unique.length > maxUniqueAddresses) {
    throw new FaviconError(CODES.BLOCKED_TARGET, 'DNS returned too many unique addresses');
  }

  // Prefer IPv4 for compatibility with environments without working IPv6.
  const pinned = unique.find((a) => a.family === 4) || unique[0];

  return {
    hostname: host,
    addresses: unique,
    pinned,
    ipLiteral: false,
  };
}

/**
 * Create the `lookup` function passed to http.request/https.request.
 * It ignores the resolver's own DNS and returns only the pre-validated pin.
 */

/** Canonical key so textual IPv6 variants count as one unique address. */
function dedupeKey(address, family) {
  if (family === 4) return `v4:${address}`;
  const groups = parseIPv6(address);
  if (!groups) return `v6:${address.toLowerCase()}`;
  if (groups[0] === 0 && groups[1] === 0 && groups[2] === 0 &&
      groups[3] === 0 && groups[4] === 0 && groups[5] === 0xffff) {
    return `v4:${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
  }
  return `v6:${groups.map((g) => g.toString(16).padStart(4, '0')).join(':')}`;
}


/** Convert an IPv4-mapped IPv6 address to dotted IPv4, if applicable. */
function mappedIPv4(address) {
  if (net.isIP(address) !== 6) return null;
  const groups = parseIPv6(address);
  if (!groups) return null;
  if (groups[0] === 0 && groups[1] === 0 && groups[2] === 0 &&
      groups[3] === 0 && groups[4] === 0 && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
  }
  return null;
}

function createPinnedLookup(expectedHost, pin) {
  const expected = String(expectedHost || '').toLowerCase();
  return function pinnedLookup(hostname, options, callback) {
    if (String(hostname || '').toLowerCase() !== expected) {
      callback(Object.assign(new Error('hostname mismatch'), { code: 'EHOSTMISMATCH' }));
      return;
    }
    if (options && options.all) {
      callback(null, [{ address: pin.address, family: pin.family }]);
      return;
    }
    callback(null, pin.address, pin.family);
  };
}

module.exports = {
  MAX_ADDRESSES,
  dedupeKey,
  mappedIPv4,
  MAX_RAW_ADDRESSES,
  MAX_UNIQUE_ADDRESSES,
  DNS_MAX_IN_FLIGHT,
  DNS_TIMEOUT_MS,
  createDnsWorkLimiter,
  sharedDnsWorkLimiter,
  withTimeout,
  resolveAndPin,
  createPinnedLookup,
};
