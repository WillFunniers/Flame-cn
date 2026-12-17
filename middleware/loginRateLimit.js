'use strict';

const { createRateLimiter, requestKey } = require('../utils/favicon/rate-limit');

const sharedLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 10 });

/**
 * Fixed-window login attempt limit. Keyed by socket IP only, never by a
 * client-supplied token or X-Forwarded-For. This is per-process; see the
 * deployment limits document for proxy/multi-instance caveats.
 */
function loginRateLimit(options = {}) {
  const limiter = options.limiter || sharedLimiter;
  return function loginRateLimitMiddleware(req, res, next) {
    const result = limiter.check(requestKey(req));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfter));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: 'Too many login attempts',
      });
      return;
    }
    next();
  };
}

module.exports = {
  loginRateLimit,
};
