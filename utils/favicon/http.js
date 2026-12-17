'use strict';

const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const { URL, urlToHttpOptions } = require('node:url');
const { CODES, FaviconError, errorCode } = require('./errors');
const { normalizeTarget } = require('./url');
const { resolveAndPin, createPinnedLookup } = require('./dns');
const { assertPublicAddress } = require('./ip');
const { Deadline } = require('./deadline');

const LIMITS = Object.freeze({
  html: 1024 * 1024,
  manifest: 256 * 1024,
  icon: 256 * 1024,
});
const DEFAULT_MAX_BYTES = LIMITS.icon;
const DEFAULT_MAX_REDIRECTS = 3;
const DEFAULT_PORTS = [80, 443];
const USER_AGENT = 'FlameFavicon/1.0';

function isRedirect(statusCode) {
  return [301, 302, 303, 307, 308].includes(statusCode);
}

function requestOptionsFor(target, pin, extra = {}) {
  const options = {
    ...urlToHttpOptions(target.urlObject),
    method: 'GET',
    agent: false,
    autoSelectFamily: false,
    lookup: createPinnedLookup(target.hostname, pin),
    headers: {
      'Accept-Encoding': 'identity',
      'User-Agent': USER_AGENT,
      Accept: extra.accept || '*/*',
      Connection: 'close',
      ...(extra.headers || {}),
    },
    maxHeaderSize: 16 * 1024,
    // Only a trusted CA bundle is accepted from the test seam. Never allow
    // `rejectUnauthorized:false` or a custom checkServerIdentity.
    ...(extra.tls && extra.tls.ca ? { ca: extra.tls.ca } : {}),
  };

  // Never allow Basic auth derived from a URL; the URL layer rejects userinfo,
  // this is defensive in depth.
  delete options.auth;

  // Keep the original hostname for Host and TLS SNI. Only the TCP target is
  // pinned via lookup.
  if (target.protocol === 'https:' && !target.isIpLiteral) {
    options.servername = target.hostname;
  }

  return options;
}

function createHttpClient(options = {}) {
  const testOnlyKeys = ['assertAddress', 'lookup', 'allowedPorts', 'tlsOptions', 'resolveAndPin', 'dnsLimiter'].filter(
    (key) => options[key] !== undefined
  );
  if (!options.testMode && testOnlyKeys.length) {
    throw new Error('Test-only favicon HTTP options require testMode:true');
  }
  const resolve = options.resolveAndPin || resolveAndPin;
  const assertAddress = options.assertAddress || assertPublicAddress;
  const lookup = options.lookup;
  // Undefined means "let URL policy apply scheme-specific defaults".
  // A test-only explicit allowlist can override it.
  const allowedPorts = options.allowedPorts;
  const maxRedirects = options.maxRedirects || DEFAULT_MAX_REDIRECTS;
  const userAgent = options.userAgent || USER_AGENT;
  // Test-only TLS options (e.g. `ca` for a local self-signed test server).
  // Production callers must not pass this; certificate verification is never
  // disabled by this module.
  const tlsOptions = options.tlsOptions || null;
  const dnsLimiter = options.dnsLimiter;

  async function request(input, requestOptions = {}) {
    const deadline = requestOptions.deadline instanceof Deadline
      ? requestOptions.deadline
      : new Deadline(requestOptions.totalTimeoutMs || 10000);
    const maxBytes = requestOptions.maxBytes || DEFAULT_MAX_BYTES;
    const redirectLimit = requestOptions.maxRedirects || maxRedirects;
    const accept = requestOptions.accept || '*/*';
    const signal = requestOptions.signal;

    // Always re-apply the policy, even if a caller passes a pre-normalized
    // target object; this prevents an internal caller from bypassing ports.
    const inputHref = input && typeof input === 'object' ? input.href : input;
    let target = normalizeTarget(inputHref, { allowedPorts });
    let redirects = 0;
    const seen = new Set();

    for (;;) {
      deadline.assert();
      if (signal && signal.aborted) {
        throw new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted');
      }
      const key = target.href;
      if (seen.has(key)) {
        throw new FaviconError(CODES.BLOCKED_REDIRECT, 'Redirect loop detected');
      }
      seen.add(key);

      let pin;
      if (target.isIpLiteral) {
        const classified = assertAddress(target.ip);
        pin = { address: target.ip, family: net.isIP(target.ip) === 6 ? 6 : 4 };
        // assertAddress may return undefined in test injection; use IP family.
        if (classified && classified.address) {
          pin = { address: classified.address, family: classified.family };
        }
      } else {
        const resolved = await resolve(target.hostname, {
          lookup,
          assertAddress,
          dnsLimiter,
          signal,
          timeoutMs: deadline.slice(3000),
        });
        pin = resolved.pinned;
      }
      if (signal && signal.aborted) {
        throw new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted');
      }

      const response = await performRequest(target, pin, {
        deadline,
        maxBytes,
        accept,
        userAgent,
        tlsOptions,
        signal,
      });

      if (!isRedirect(response.statusCode)) return response;

      if (redirects >= redirectLimit) {
        throw new FaviconError(CODES.TOO_MANY_REDIRECTS, 'Too many redirects');
      }
      const location = response.headers.location;
      if (!location) {
        throw new FaviconError(CODES.UPSTREAM_ERROR, 'Redirect without Location');
      }

      let nextUrl;
      try {
        nextUrl = new URL(location, target.urlObject);
      } catch (err) {
        throw new FaviconError(CODES.BLOCKED_REDIRECT, 'Invalid redirect target');
      }

      if (target.protocol === 'https:' && nextUrl.protocol === 'http:') {
        throw new FaviconError(CODES.BLOCKED_REDIRECT, 'HTTPS downgrade is not allowed');
      }

      target = normalizeTarget(nextUrl.href, { allowedPorts });
      redirects += 1;
    }
  }

  function performRequest(target, pin, opts) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let req;
      let res;
      let timer;
      const signal = opts.signal;
      const onAbort = () => {
        fail(new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted'));
      };

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        timer = null;
        if (signal) signal.removeEventListener('abort', onAbort);
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (res) {
          try { res.destroy(); } catch (_) { /* ignore */ }
        }
        if (req) {
          try { req.destroy(); } catch (_) { /* ignore */ }
        }
        reject(err instanceof FaviconError
          ? err
          : new FaviconError(CODES.UPSTREAM_ERROR, 'Upstream request failed', { causeCode: errorCode(err) }));
      };

      const succeed = (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };

      try {
        const transport = target.protocol === 'https:' ? https : http;
        const requestOptions = requestOptionsFor(target, pin, {
          accept: opts.accept,
          headers: opts.headers,
          tls: opts.tlsOptions,
        });
        requestOptions.headers['User-Agent'] = opts.userAgent;

        req = transport.request(requestOptions);
      } catch (err) {
        fail(err);
        return;
      }

      // Absolute deadline covers DNS (outside), connect, TLS, headers and body.
      const remaining = opts.deadline.remaining();
      if (remaining <= 0) {
        fail(new FaviconError(CODES.TIMEOUT, 'Favicon request timed out'));
        return;
      }
      timer = setTimeout(() => {
        fail(new FaviconError(CODES.TIMEOUT, 'Favicon request timed out'));
      }, remaining);
      if (typeof timer.unref === 'function') timer.unref();

      if (signal) {
        if (signal.aborted) {
          fail(new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted'));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      // Socket inactivity timeout, subordinate to the absolute deadline.
      req.setTimeout(Math.min(5000, Math.max(1, opts.deadline.remaining())), () => {
        fail(new FaviconError(CODES.TIMEOUT, 'Favicon request timed out'));
      });

      req.on('error', (err) => fail(err));
      req.on('response', (response) => {
        res = response;
        if (opts.deadline.expired()) {
          fail(new FaviconError(CODES.TIMEOUT, 'Favicon request timed out'));
          return;
        }

        const statusCode = response.statusCode || 0;

        if (isRedirect(statusCode)) {
          try { response.destroy(); } catch (_) { /* ignore */ }
          succeed({
            statusCode,
            headers: response.headers,
            body: Buffer.alloc(0),
            url: target.href,
            redirects: 0,
          });
          return;
        }

        if (statusCode < 200 || statusCode >= 300) {
          // Do not download error bodies: they are not needed and may be huge.
          try { response.destroy(); } catch (_) { /* ignore */ }
          succeed({
            statusCode,
            headers: response.headers,
            body: Buffer.alloc(0),
            url: target.href,
            redirects: 0,
          });
          return;
        }

        const encoding = response.headers['content-encoding'];
        if (encoding && String(encoding).toLowerCase() !== 'identity') {
          fail(new FaviconError(CODES.UNSUPPORTED_ENCODING, 'Compressed responses are not accepted'));
          return;
        }

        const contentLength = response.headers['content-length'];
        if (contentLength !== undefined) {
          const declared = Number(contentLength);
          if (!Number.isFinite(declared) || declared < 0) {
            fail(new FaviconError(CODES.UPSTREAM_ERROR, 'Invalid Content-Length'));
            return;
          }
          if (declared > opts.maxBytes) {
            fail(new FaviconError(CODES.TOO_LARGE, 'Response exceeds the size limit'));
            return;
          }
        }

        const chunks = [];
        let total = 0;

        response.on('data', (chunk) => {
          if (settled) return;
          total += chunk.length;
          if (opts.deadline.expired()) {
            fail(new FaviconError(CODES.TIMEOUT, 'Favicon request timed out'));
            return;
          }
          if (total > opts.maxBytes) {
            fail(new FaviconError(CODES.TOO_LARGE, 'Response exceeds the size limit'));
            return;
          }
          chunks.push(chunk);
        });

        response.on('end', () => {
          if (settled) return;
          succeed({
            statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks, total),
            url: target.href,
            redirects: 0,
          });
        });

        response.on('aborted', () => {
          fail(new FaviconError(CODES.UPSTREAM_ERROR, 'Response aborted'));
        });
        response.on('error', (err) => fail(err));
      });

      req.end();
    });
  }

  return { request };
}

module.exports = {
  LIMITS,
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_PORTS,
  USER_AGENT,
  isRedirect,
  requestOptionsFor,
  createHttpClient,
};
