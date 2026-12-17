'use strict';

const { CODES, FaviconError } = require('./errors');
const { Deadline } = require('./deadline');
const { LIMITS, createHttpClient } = require('./http');
const { normalizeTarget } = require('./url');
const { parseFaviconHtml, parseManifestIcons } = require('./html');
const { rankCandidates } = require('./score');
const { downloadIcon } = require('./download');

const ROOT_PATHS = ['/favicon.ico', '/favicon.png', '/apple-touch-icon.png'];
const NOOP_SEMAPHORE = { tryAcquire: () => true, release() {} };

function isHtml(contentType) {
  const value = String(contentType || '').toLowerCase();
  return !value || value.includes('text/html') || value.includes('application/xhtml+xml');
}

function rootCandidates(pageUrl, options = {}) {
  const origin = new URL(pageUrl).origin;
  return ROOT_PATHS.map((path) => {
    try {
      const url = normalizeTarget(new URL(path, origin).href, { allowedPorts: options.allowedPorts }).href;
      return { url, role: 'probe', source: 'probe', type: '', sizes: [] };
    } catch (_) {
      return null;
    }
  }).filter(Boolean);
}

/**
 * Discover and cache one favicon for an already-normalized user URL.
 *
 * All network access uses the hardened http client and downloadIcon/cache. This
 * module never uses axios/fetch and never writes bookmarks.
 *
 * @param {string} rawUrl
 * @param {{
 *   client?: ReturnType<typeof createHttpClient>,
 *   cacheDir?: string,
 *   totalTimeoutMs?: number,
 *   maxCandidates?: number,
 *   maxDownloads?: number,
 *   signal?: AbortSignal
 * }} [options]
 */
async function discoverFavicon(rawUrl, options = {}) {
  const deadline = options.deadline instanceof Deadline
    ? options.deadline
    : new Deadline(options.totalTimeoutMs || 10000);
  const client = options.client || createHttpClient();
  const target = normalizeTarget(rawUrl, { allowedPorts: options.allowedPorts });
  const candidates = [];

  let page = null;
  try {
    page = await client.request(target.href, {
      maxBytes: LIMITS.html,
      deadline,
      signal: options.signal,
      accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
    });
  } catch (err) {
    if (err instanceof FaviconError) {
      if (options.signal && options.signal.aborted) throw err;
      if (err.code === CODES.SERVER_BUSY || err.code === CODES.BLOCKED_TARGET ||
          err.code === CODES.BLOCKED_REDIRECT || err.code === CODES.INVALID_URL ||
          err.code === CODES.UNSUPPORTED_SCHEME) {
        throw err;
      }
      // Upstream/timeout/too-large: continue with root probes if time remains.
    } else {
      throw err;
    }
  }

  let parsed = null;
  if (page && page.statusCode === 200 && isHtml(page.headers['content-type'])) {
    try {
      parsed = parseFaviconHtml(page.body.toString('utf8'), page.url, { allowedPorts: options.allowedPorts });
      candidates.push(...parsed.icons);
    } catch (_) {
      parsed = null;
    }
  }

  if (options.signal && options.signal.aborted) {
    throw new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted');
  }

  if (parsed && parsed.manifestUrl) {
    try {
      const manifest = await client.request(parsed.manifestUrl, {
        maxBytes: LIMITS.manifest,
        deadline,
        signal: options.signal,
        accept: 'application/manifest+json,application/json;q=0.9,*/*;q=0.1',
      });
      if (manifest.statusCode === 200) {
        const json = JSON.parse(manifest.body.toString('utf8').replace(/^\uFEFF/, ''));
        candidates.push(...parseManifestIcons(json, manifest.url, { allowedPorts: options.allowedPorts }));
      }
    } catch (err) {
      // A broken/blocked manifest must not abort discovery or bypass security.
      if (err instanceof FaviconError && err.code === CODES.SERVER_BUSY) throw err;
      if (err instanceof FaviconError && err.code === CODES.BLOCKED_TARGET) {
        // Ignore the malicious manifest; root probes may still be safe.
      }
    }
  }

  const finalPageUrl = page && page.url ? page.url : target.href;
  candidates.push(...rootCandidates(finalPageUrl, { allowedPorts: options.allowedPorts }));

  const ranked = rankCandidates(candidates, { max: options.maxCandidates || 12 });
  const maxDownloads = options.maxDownloads || 4;
  let lastError = null;

  for (const candidate of ranked.slice(0, maxDownloads)) {
    if (options.signal && options.signal.aborted) {
      throw new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted');
    }
    if (deadline.expired()) break;
    try {
      const stored = await downloadIcon(candidate.url, {
        client,
        cacheDir: options.cacheDir,
        deadline,
        signal: options.signal,
        maxBytes: LIMITS.icon,
        // The public API middleware owns the global concurrency slot for the
        // whole discovery; do not double-acquire per candidate.
        semaphore: NOOP_SEMAPHORE,
      });
      return {
        ...stored,
        sourceType: candidate.source,
      };
    } catch (err) {
      lastError = err;
      if (options.signal && options.signal.aborted) {
        throw new FaviconError(CODES.UPSTREAM_ERROR, 'Request aborted');
      }
      if (err instanceof FaviconError && (err.code === CODES.SERVER_BUSY || err.code === CODES.CACHE_FULL || err.code === CODES.CACHE_WRITE_FAILED)) {
        throw err;
      }
    }
  }

  throw new FaviconError(CODES.UPSTREAM_ERROR, 'No usable icon found');
}

module.exports = {
  ROOT_PATHS,
  discoverFavicon,
  rootCandidates,
};
