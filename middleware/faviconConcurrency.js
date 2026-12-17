'use strict';

const { createSemaphore } = require('../utils/favicon/rate-limit');

const sharedSemaphore = createSemaphore(4);

/**
 * Global concurrency gate for favicon API requests. It is acquired before the
 * handler and released on response finish/close, so the slot covers the whole
 * discovery/download/cache operation and every error path.
 */
function faviconConcurrency(options = {}) {
  const semaphore = options.semaphore || sharedSemaphore;
  return function faviconConcurrencyMiddleware(req, res, next) {
    if (!semaphore.tryAcquire()) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({
        success: false,
        code: 'SERVER_BUSY',
        error: 'Favicon service is busy',
      });
      return;
    }

    const controller = new AbortController();
    res.locals.faviconAbortController = controller;

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      // Abort upstream work first, then release the global slot.
      try { controller.abort(); } catch (_) { /* ignore */ }
      semaphore.release();
    };
    res.once('finish', release);
    res.once('close', release);
    next();
  };
}

module.exports = {
  faviconConcurrency,
};
