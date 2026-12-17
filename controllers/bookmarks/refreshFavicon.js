'use strict';

const asyncWrapper = require('../../middleware/asyncWrapper');
const Bookmark = require('../../models/Bookmark');
const { CODES, FaviconError } = require('../../utils/favicon/errors');
const { discoverFavicon } = require('../../utils/favicon/discovery');
const { refreshBookmarkFavicon } = require('../../utils/favicon/refresh-service');
const { sendFaviconError } = require('../../utils/favicon/api-error');
const { abortOnResponseClose } = require('../../utils/favicon/request-abort');

/**
 * POST /api/bookmarks/:id/favicon/refresh
 * Uses only bookmark.url from the database. force only bypasses manual-icon
 * protection; it never bypasses resolver/auth/rate/concurrency limits.
 */
const refreshFavicon = asyncWrapper(async (req, res) => {
  const controller = res.locals.faviconAbortController || new AbortController();
  const removeAbortListener = res.locals.faviconAbortController
    ? () => {}
    : abortOnResponseClose(res, controller);
  try {
    const body = req.body || {};
    if (Object.prototype.hasOwnProperty.call(body, 'url')) {
      throw new FaviconError(CODES.INVALID_BODY, 'A URL must not be supplied', { statusCode: 400 });
    }
    if (body.force !== undefined && typeof body.force !== 'boolean') {
      throw new FaviconError(CODES.INVALID_BODY, 'force must be a boolean', { statusCode: 400 });
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      throw new FaviconError(CODES.BOOKMARK_NOT_FOUND, 'Bookmark not found', { statusCode: 404 });
    }

    const { bookmark, meta } = await refreshBookmarkFavicon({
      bookmarkId: id,
      force: body.force === true,
      Bookmark,
      discover: (url, opts) => discoverFavicon(url, { ...opts, signal: controller.signal }),
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, data: bookmark, meta });
  } catch (err) {
    return sendFaviconError(res, err);
  } finally {
    removeAbortListener();
  }
});

module.exports = refreshFavicon;
