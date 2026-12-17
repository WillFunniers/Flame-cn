'use strict';

const asyncWrapper = require('../../middleware/asyncWrapper');
const { CODES, FaviconError } = require('../../utils/favicon/errors');
const { discoverFavicon } = require('../../utils/favicon/discovery');
const { sendFaviconError } = require('../../utils/favicon/api-error');
const { abortOnResponseClose } = require('../../utils/favicon/request-abort');

/**
 * POST /api/favicons/resolve
 * Discover + cache one favicon. No bookmark/DB writes.
 */
const resolveFavicon = asyncWrapper(async (req, res) => {
  const controller = res.locals.faviconAbortController || new AbortController();
  const removeAbortListener = res.locals.faviconAbortController
    ? () => {}
    : abortOnResponseClose(res, controller);
  try {
    const url = req.body && req.body.url;
    if (typeof url !== 'string' || !url.trim() || url.length > 2048) {
      throw new FaviconError(CODES.INVALID_BODY, 'A URL is required', { statusCode: 400 });
    }
    const result = await discoverFavicon(url.trim(), { signal: controller.signal });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      success: true,
      data: {
        icon: result.icon,
        format: result.format,
        bytes: result.bytes,
        width: result.width,
        height: result.height,
        cached: Boolean(result.cached),
      },
    });
  } catch (err) {
    return sendFaviconError(res, err);
  } finally {
    removeAbortListener();
  }
});

module.exports = resolveFavicon;
