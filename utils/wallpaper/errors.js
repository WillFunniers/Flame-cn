'use strict';

class WallpaperError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = 'WallpaperError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

module.exports = { WallpaperError };
