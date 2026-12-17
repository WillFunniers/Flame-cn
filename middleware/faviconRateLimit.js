'use strict';

const { createRateLimiter, requestKey } = require('../utils/favicon/rate-limit');

const sharedLimiter = createRateLimiter();

/**
 * Reusable Express middleware for the future favicon resolve/refresh routes.
 * It is intentionally not mounted yet: the security foundation is provided
 * elsewhere; the public endpoints own their wiring.
 *
 * Trust boundary: `requestKey()` uses only the socket remote address (IPv6
 * /64); it never trusts X-Forwarded-For or an attacker-rotatable token.
 */
function faviconRateLimit(options = {}) {
  const limiter = options.limiter || (Object.keys(options).length ? createRateLimiter(options) : sharedLimiter);
  return function faviconRateLimitMiddleware(req, res, next) {
    const result = limiter.check(requestKey(req));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfter));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: 'Too many favicon requests',
      });
      return;
    }
    next();
  };
}

module.exports = {
  faviconRateLimit,
};
