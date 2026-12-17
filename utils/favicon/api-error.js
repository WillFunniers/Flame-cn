'use strict';

const { CODES, FaviconError } = require('./errors');

/**
 * Map internal FaviconError to the public API contract.
 * Target-side failures are deliberately collapsed to 404 ICON_NOT_FOUND so
 * the endpoint cannot be used as an internal-network oracle.
 */
function publicError(err) {
  if (!(err instanceof FaviconError)) {
    return { status: 500, code: 'INTERNAL_ERROR', error: 'Internal server error' };
  }
  switch (err.code) {
    case CODES.INVALID_URL:
      return { status: 400, code: 'INVALID_URL', error: 'Invalid URL' };
    case CODES.UNSUPPORTED_SCHEME:
      return { status: 400, code: 'UNSUPPORTED_SCHEME', error: 'Only http and https are supported' };
    case CODES.INVALID_BODY:
      return { status: 400, code: 'INVALID_BODY', error: 'Invalid request body' };
    case CODES.ICON_MANUAL_PROTECTED:
      return {
        status: 409,
        code: 'ICON_MANUAL_PROTECTED',
        error: 'Icon is manually set',
        details: { requiresForce: true },
      };
    case CODES.BOOKMARK_NOT_FOUND:
      return { status: 404, code: 'BOOKMARK_NOT_FOUND', error: 'Bookmark not found' };
    case CODES.BOOKMARK_CHANGED:
      return { status: 409, code: 'BOOKMARK_CHANGED', error: 'Bookmark changed during refresh' };
    case CODES.CACHE_FULL:
      return { status: 507, code: 'CACHE_FULL', error: 'Favicon cache is full' };
    case CODES.CACHE_WRITE_FAILED:
      return { status: 500, code: 'CACHE_WRITE_FAILED', error: 'Could not write favicon cache' };
    case CODES.SERVER_BUSY:
      return { status: 503, code: 'SERVER_BUSY', error: 'Favicon service is busy' };
    case CODES.RATE_LIMITED:
      return { status: 429, code: 'RATE_LIMITED', error: 'Too many favicon requests' };
    default:
      // BLOCKED_TARGET, BLOCKED_REDIRECT, TIMEOUT, TOO_LARGE,
      // UNSUPPORTED_ENCODING/FORMAT, INVALID_IMAGE, UPSTREAM_ERROR,
      // TOO_MANY_REDIRECTS, ICON_NOT_FOUND, etc.
      return { status: 404, code: 'ICON_NOT_FOUND', error: 'No usable icon found' };
  }
}

function sendFaviconError(res, err) {
  if (res.writableEnded || res.destroyed || res.headersSent) return res;
  const payload = publicError(err);
  res.setHeader('Cache-Control', 'no-store');
  if (payload.status === 503) res.setHeader('Retry-After', '2');
  return res.status(payload.status).json({
    success: false,
    code: payload.code,
    error: payload.error,
    ...(payload.details ? { details: payload.details } : {}),
  });
}

module.exports = {
  publicError,
  sendFaviconError,
};
