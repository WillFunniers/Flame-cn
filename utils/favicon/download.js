'use strict';

const { CODES, FaviconError } = require('./errors');
const { Deadline } = require('./deadline');
const { createHttpClient } = require('./http');
const { put, CACHE_DIR } = require('./cache');
const { createSemaphore } = require('./rate-limit');

const ICON_MAX_BYTES = 256 * 1024;
const DEFAULT_SEMAPHORE = createSemaphore(4);

/**
 * Download one already-discovered icon URL, validate it, and persist it in the
 * content-addressed cache. Discovery/ranking is intentionally out of scope for
 * this module.
 *
 * @param {string} url
 * @param {{
 *   client?: ReturnType<typeof createHttpClient>,
 *   cacheDir?: string,
 *   maxBytes?: number,
 *   deadline?: Deadline,
 *   totalTimeoutMs?: number
 * }} [options]
 */
async function downloadIcon(url, options = {}) {
  const semaphore = options.semaphore || DEFAULT_SEMAPHORE;
  if (!semaphore.tryAcquire()) {
    throw new FaviconError(CODES.SERVER_BUSY, 'Too many concurrent favicon downloads', { statusCode: 503 });
  }
  try {
    const client = options.client || createHttpClient();
    const maxBytes = options.maxBytes === undefined ? ICON_MAX_BYTES : options.maxBytes;
    const deadline = options.deadline instanceof Deadline
      ? options.deadline
      : new Deadline(options.totalTimeoutMs || 10000);

    const response = await client.request(url, {
      maxBytes,
      deadline,
      signal: options.signal,
      accept: 'image/png,image/jpeg,image/x-icon,image/vnd.microsoft.icon;q=0.9,*/*;q=0.1',
    });

    if (response.statusCode !== 200) {
      throw new FaviconError(CODES.UPSTREAM_ERROR, 'Icon download failed');
    }

    const stored = await put(response.body, {
      dir: options.cacheDir || CACHE_DIR,
      maxBytes,
      maxTotalBytes: options.maxTotalBytes,
      maxFiles: options.maxFiles,
    });

    return {
      ...stored,
      sourceStatus: response.statusCode,
    };
  } finally {
    semaphore.release();
  }
}

module.exports = {
  ICON_MAX_BYTES,
  downloadIcon,
};
