'use strict';

const path = require('node:path');
const fsp = require('node:fs/promises');
const express = require('express');
const { CACHE_DIR, CACHE_FILE_RE } = require('./cache');

const FAVICON_ROUTE = '/uploads/favicons';

function notFound(res) {
  res.status(404).type('text/plain').send('Not Found');
}

/**
 * Guard the favicon static route before express.static:
 * - only exact `<64hex>.<png|ico|jpg>` names
 * - decoded `..`, encoded slashes and nested paths are rejected
 * - symlinks are rejected (lstat, never followed)
 * - missing files fall through to express.static with fallthrough:false -> 404
 */

/**
 * Normalize/decoding gate for the whole `/uploads` namespace.
 *
 * Express mounts `/uploads/favicons` by its literal path. Encoded aliases such
 * as `%66avicons`, `favicons%2F...`, `//favicons`, `/./favicons` do not match
 * that mount and would otherwise fall through to the generic `/uploads`
 * static handler, bypassing the guard/headers and symlink checks.
 *
 * This gate runs before both the dedicated and generic static mounts:
 * - any path whose decoded first segment is `favicons` must be the canonical
 *   literal `/favicons/...` form; aliases are rejected;
 * - `.`/`..`/backslash/NUL in `/uploads` are rejected;
 * - other manual-upload paths continue to the generic handler unchanged.
 */
function faviconNamespaceGate(req, res, next) {
  // req.url is already stripped by app.use('/uploads', ...), and Express
  // collapses // in req.path. Use originalUrl and strip the mount prefix so
  // the raw duplicate slash survives the check.
  const original = String(req.originalUrl || req.url || '').split('?')[0];
  const prefix = '/uploads';
  const rawPath = original === prefix
    ? '/'
    : (original.startsWith(prefix + '/') ? original.slice(prefix.length) : original);
  // Reject duplicate slashes before Express/serve-static can normalize them.
  // `//favicons/...` does not match the dedicated mount and would otherwise
  // fall through to the generic /uploads handler.
  if (rawPath.includes('//')) {
    notFound(res);
    return;
  }
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch (err) {
    notFound(res);
    return;
  }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.includes('//')) {
    notFound(res);
    return;
  }

  const rawSegments = decoded.split('/').filter((segment) => segment !== '');
  if (rawSegments.includes('..')) {
    notFound(res);
    return;
  }
  const segments = rawSegments.filter((segment) => segment !== '.');
  const normalized = `/${segments.join('/')}`;

  if (segments.length > 0 && segments[0].toLowerCase() === 'favicons') {
    // Only the exact literal canonical form may enter the dedicated route.
    if (segments[0] !== 'favicons' || rawPath !== normalized) {
      notFound(res);
      return;
    }
  }
  next();
}

function faviconStaticGuard(dir = CACHE_DIR) {
  const root = path.resolve(dir);
  return async function guard(req, res, next) {
    let rel;
    try {
      rel = decodeURIComponent(String(req.path || '').replace(/^\/+/, ''));
    } catch (err) {
      notFound(res);
      return;
    }

    if (!CACHE_FILE_RE.test(rel) || rel.includes('/') || rel.includes('\\')) {
      notFound(res);
      return;
    }

    const fullPath = path.resolve(root, rel);
    if (!fullPath.startsWith(root + path.sep)) {
      notFound(res);
      return;
    }

    try {
      const rootStat = await fsp.lstat(root);
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
        notFound(res);
        return;
      }
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        next();
        return;
      }
      // Do not pass a raw fs error (which may contain an absolute path) to
      // the global error handler.
      notFound(res);
      return;
    }

    let stat;
    try {
      stat = await fsp.lstat(fullPath);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        next(); // express.static + fallthrough:false produces 404
        return;
      }
      notFound(res);
      return;
    }

    if (!stat.isFile() || stat.isSymbolicLink()) {
      notFound(res);
      return;
    }

    next();
  };
}

function faviconStaticOptions(dir = CACHE_DIR) {
  return {
    fallthrough: false,
    index: false,
    redirect: false,
    dotfiles: 'deny',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    },
  };
}

/**
 * Mount the dedicated favicon route. Must be called before the generic
 * `/uploads` static mount so it wins for `/uploads/favicons/*`.
 */
function mountFaviconStatic(app, options = {}) {
  const dir = options.dir || CACHE_DIR;
  const router = express.Router();
  router.use(faviconStaticGuard(dir));
  router.use(express.static(path.resolve(dir), faviconStaticOptions(dir)));
  // Keep fs/static errors inside this router and return a generic response;
  // never forward an error message that could contain a filesystem path.
  router.use((err, req, res, next) => {
    res.status(404).type('text/plain').send('Not Found');
  });
  // The gate must be mounted before the dedicated route, but at the wider
  // `/uploads` prefix so encoded aliases are caught too. Keeping it inside
  // mountFaviconStatic prevents future callers from forgetting it.
  app.use('/uploads', faviconNamespaceGate);
  app.use(FAVICON_ROUTE, router);
  return router;
}

module.exports = {
  FAVICON_ROUTE,
  faviconNamespaceGate,
  faviconStaticGuard,
  faviconStaticOptions,
  mountFaviconStatic,
};
