'use strict';

/**
 * Internal error codes for the favicon security/cache core.
 *
 * These are intentionally separate from the public API envelope: target-side
 * failures must be collapsed to a generic ICON_NOT_FOUND by the future route,
 * while logs may keep the more precise internal code.
 */
const CODES = Object.freeze({
  INVALID_URL: 'INVALID_URL',
  UNSUPPORTED_SCHEME: 'UNSUPPORTED_SCHEME',
  BLOCKED_TARGET: 'BLOCKED_TARGET',
  BLOCKED_REDIRECT: 'BLOCKED_REDIRECT',
  TOO_MANY_REDIRECTS: 'TOO_MANY_REDIRECTS',
  TIMEOUT: 'TIMEOUT',
  TOO_LARGE: 'TOO_LARGE',
  UNSUPPORTED_ENCODING: 'UNSUPPORTED_ENCODING',
  UNSUPPORTED_FORMAT: 'UNSUPPORTED_FORMAT',
  INVALID_IMAGE: 'INVALID_IMAGE',
  CACHE_WRITE_FAILED: 'CACHE_WRITE_FAILED',
  CACHE_FULL: 'CACHE_FULL',
  INVALID_CACHE_PATH: 'INVALID_CACHE_PATH',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVER_BUSY: 'SERVER_BUSY',
  UPSTREAM_ERROR: 'UPSTREAM_ERROR',
  ICON_NOT_FOUND: 'ICON_NOT_FOUND',
  ICON_MANUAL_PROTECTED: 'ICON_MANUAL_PROTECTED',
  BOOKMARK_NOT_FOUND: 'BOOKMARK_NOT_FOUND',
  BOOKMARK_CHANGED: 'BOOKMARK_CHANGED',
  INVALID_BODY: 'INVALID_BODY',
});

class FaviconError extends Error {
  /**
   * @param {string} code one of CODES
   * @param {string} message generic, must not contain a target host/IP
   * @param {{causeCode?: string, statusCode?: number, publicCode?: string, details?: object}} [options]
   */
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'FaviconError';
    this.code = code;
    this.statusCode = options.statusCode || 404;
    this.publicCode = options.publicCode || 'ICON_NOT_FOUND';
    // Never attach the raw upstream error: Node DNS/TLS errors include the
    // target hostname and would leak through errorHandler's dev logging.
    if (options.causeCode) this.causeCode = String(options.causeCode);
    if (options.details) this.details = options.details;
  }
}

function errorCode(err) {
  return err && typeof err.code === 'string' ? err.code : 'UNKNOWN';
}

function isFaviconError(err) {
  return err instanceof FaviconError;
}

module.exports = {
  CODES,
  FaviconError,
  errorCode,
  isFaviconError,
};
