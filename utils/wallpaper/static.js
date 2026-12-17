'use strict';

const { readWallpaper, UPLOADS_DIR } = require('./store');

/**
 * Dedicated wallpaper response. The historical fixed path is kept for
 * compatibility, while Content-Type is derived from actual magic bytes (not
 * from the .png filename). Missing/invalid files return 404 instead of SPA.
 */
async function serveWallpaper(req, res, options = {}) {
  try {
    const data = await readWallpaper(options.dir || UPLOADS_DIR);
    if (!data) {
      res.status(404).type('text/plain').send('Not Found');
      return;
    }
    res.setHeader('Content-Type', data.info.mime);
    res.setHeader('Content-Length', String(data.buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.status(200).end(data.buffer);
  } catch (err) {
    res.status(404).type('text/plain').send('Not Found');
  }
}

module.exports = { serveWallpaper };
