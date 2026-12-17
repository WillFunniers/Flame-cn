'use strict';

const { cleanup } = require('./cache');

/**
 * Collect all referenced icon values from the bookmarks table.
 * The model is injectable so tests do not need sqlite3.
 */
async function collectReferencedIcons(model) {
  const Bookmark = model || require('../../models/Bookmark');
  const rows = await Bookmark.findAll({ attributes: ['icon'] });
  return rows.map((row) => row.icon);
}

/**
 * Cleanup wrapper for a future job/CLI. It is intentionally not
 * scheduled here; this module only provides the mechanism and dry-run capability.
 *
 * Default cleanup options are dry-run, so callers must explicitly pass
 * `dryRun:false` to delete files.
 */
async function cleanupFromBookmarks(options = {}) {
  const referencedIcons = Array.isArray(options.referencedIcons)
    ? options.referencedIcons
    : await collectReferencedIcons(options.model);
  const { model, ...cleanupOptions } = options;
  return cleanup({ ...cleanupOptions, referencedIcons });
}

module.exports = {
  collectReferencedIcons,
  cleanupFromBookmarks,
};
