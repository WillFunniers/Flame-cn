'use strict';

const multer = require('multer');
const ErrorResponse = require('../utils/ErrorResponse');
const { MAX_BYTES } = require('../utils/wallpaper/format');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
}).single('wallpaper');

module.exports = function wallpaperUpload(req, res, next) {
  upload(req, res, (err) => {
    if (!err) {
      next();
      return;
    }
    if (err.code === 'LIMIT_FILE_SIZE') {
      next(new ErrorResponse('Wallpaper is too large', 413, 'TOO_LARGE'));
      return;
    }
    next(new ErrorResponse('Invalid wallpaper upload', 400, 'INVALID_IMAGE'));
  });
};
