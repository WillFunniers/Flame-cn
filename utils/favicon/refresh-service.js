'use strict';

const { CODES, FaviconError } = require('./errors');
const { isAutoIcon } = require('./cache');

/**
 * Refresh one bookmark favicon from its stored URL and update the icon field.
 * The Bookmark model and discovery function are injectable for tests; the
 * production controller uses the real Sequelize model and discovery module.
 */
async function refreshBookmarkFavicon(options) {
  const {
    bookmarkId,
    force = false,
    Bookmark,
    discover,
    signal,
  } = options;
  if (!Bookmark) throw new Error('Bookmark model is required');
  if (typeof discover !== 'function') throw new Error('discover function is required');

  const bookmark = await Bookmark.findByPk(bookmarkId);
  if (!bookmark) {
    throw new FaviconError(CODES.BOOKMARK_NOT_FOUND, 'Bookmark not found', { statusCode: 404 });
  }

  const previousIcon = bookmark.icon === null ? null : (bookmark.icon || '');
  const manual = Boolean(previousIcon) && !isAutoIcon(previousIcon);
  if (manual && force !== true) {
    throw new FaviconError(CODES.ICON_MANUAL_PROTECTED, 'Icon is manually set', {
      statusCode: 409,
      details: { requiresForce: true },
    });
  }

  const result = await discover(bookmark.url, { signal });
  if (!result || !result.icon) {
    throw new FaviconError(CODES.ICON_NOT_FOUND, 'No usable icon found');
  }

  const meta = {
    icon: result.icon,
    previousIcon: previousIcon || '',
    changed: result.icon !== previousIcon,
    format: result.format,
    bytes: result.bytes,
    width: result.width,
    height: result.height,
    cached: Boolean(result.cached),
  };

  if (result.icon === previousIcon) {
    return { bookmark, meta };
  }

  const updateResult = await Bookmark.update(
    { icon: result.icon },
    { where: { id: bookmark.id, icon: previousIcon, url: bookmark.url } }
  );
  const affected = Array.isArray(updateResult) ? updateResult[0] : updateResult;
  if (!affected) {
    throw new FaviconError(CODES.BOOKMARK_CHANGED, 'Bookmark changed during refresh', {
      statusCode: 409,
    });
  }

  const updated = await Bookmark.findByPk(bookmark.id);
  return { bookmark: updated, meta };
}

module.exports = {
  refreshBookmarkFavicon,
};
