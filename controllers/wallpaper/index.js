'use strict';

const asyncWrapper = require('../../middleware/asyncWrapper');
const { WallpaperError } = require('../../utils/wallpaper/errors');
const { getWallpaper, saveWallpaper, deleteWallpaper } = require('../../utils/wallpaper/store');

function sendError(res, err) {
  if (res.headersSent) return;
  const known = err instanceof WallpaperError;
  res.setHeader('Cache-Control', 'no-store');
  res.status(known ? err.statusCode : 500).json({
    success: false,
    code: known ? err.code : 'WALLPAPER_WRITE_FAILED',
    error: known ? err.message : 'Could not update wallpaper',
  });
}

const status = asyncWrapper(async (req, res) => {
  try {
    const data = await getWallpaper();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendError(res, err);
  }
});

const upload = asyncWrapper(async (req, res) => {
  if (!req.file || !Buffer.isBuffer(req.file.buffer)) {
    res.status(400).json({ success: false, code: 'INVALID_IMAGE', error: 'A wallpaper file is required' });
    return;
  }
  try {
    const data = await saveWallpaper(req.file.buffer);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendError(res, err);
  }
});

const reset = asyncWrapper(async (req, res) => {
  try {
    const data = await deleteWallpaper();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = { status, upload, reset };
