'use strict';

const { WallpaperError } = require('./errors');

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_DIMENSION = 8192;
const MAX_PIXELS = 40 * 1024 * 1024;

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

function reject(code, message, statusCode = 415) {
  throw new WallpaperError(code, message, statusCode);
}

function checkDimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    reject('INVALID_IMAGE', 'Invalid wallpaper dimensions');
  }
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    reject('INVALID_IMAGE', 'Wallpaper dimensions are too large', 413);
  }
  return { width, height };
}

function pngInfo(buffer) {
  if (buffer.length < 45) reject('INVALID_IMAGE', 'Invalid PNG wallpaper');
  if (buffer.readUInt32BE(8) !== 13 || buffer.toString('ascii', 12, 16) !== 'IHDR') {
    reject('INVALID_IMAGE', 'Invalid PNG wallpaper');
  }
  if (buffer.toString('ascii', buffer.length - 8, buffer.length - 4) !== 'IEND') {
    reject('INVALID_IMAGE', 'Truncated PNG wallpaper');
  }
  const dims = checkDimensions(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
  return { format: 'png', mime: MIME.png, ...dims };
}

function jpegInfo(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    reject('INVALID_IMAGE', 'Invalid JPEG wallpaper');
  }
  if (buffer[buffer.length - 2] !== 0xff || buffer[buffer.length - 1] !== 0xd9) {
    reject('INVALID_IMAGE', 'Truncated JPEG wallpaper');
  }
  const sofMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    let marker = buffer[offset + 1];
    offset += 2;
    while (marker === 0xff && offset < buffer.length) {
      marker = buffer[offset];
      offset += 1;
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buffer.length) break;
    const length = buffer.readUInt16BE(offset);
    if (length < 2 || offset + length > buffer.length) break;
    if (sofMarkers.has(marker) && length >= 7) {
      const dims = checkDimensions(buffer.readUInt16BE(offset + 5), buffer.readUInt16BE(offset + 3));
      return { format: 'jpg', mime: MIME.jpg, ...dims };
    }
    offset += length;
  }
  reject('INVALID_IMAGE', 'JPEG wallpaper has no valid frame');
}

function webpInfo(buffer) {
  if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') {
    reject('INVALID_IMAGE', 'Invalid WebP wallpaper');
  }
  const riffEnd = buffer.readUInt32LE(4) + 8;
  if (riffEnd > buffer.length) reject('INVALID_IMAGE', 'Truncated WebP wallpaper');
  let offset = 12;
  while (offset + 8 <= riffEnd) {
    const fourcc = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (data + size > riffEnd) break;
    if (fourcc === 'VP8X' && size >= 10) {
      const width = 1 + buffer.readUIntLE(data + 4, 3);
      const height = 1 + buffer.readUIntLE(data + 7, 3);
      return { format: 'webp', mime: MIME.webp, ...checkDimensions(width, height) };
    }
    if (fourcc === 'VP8 ' && size >= 10 && buffer[data + 3] === 0x9d && buffer[data + 4] === 0x01 && buffer[data + 5] === 0x2a) {
      const width = buffer.readUInt16LE(data + 6) & 0x3fff;
      const height = buffer.readUInt16LE(data + 8) & 0x3fff;
      return { format: 'webp', mime: MIME.webp, ...checkDimensions(width, height) };
    }
    if (fourcc === 'VP8L' && size >= 5 && buffer[data] === 0x2f) {
      const bits = buffer.readUInt32LE(data + 1);
      return { format: 'webp', mime: MIME.webp, ...checkDimensions((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1) };
    }
    offset = data + size + (size % 2);
  }
  reject('INVALID_IMAGE', 'WebP wallpaper has no usable frame');
}

function validateWallpaper(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    reject('INVALID_IMAGE', 'Wallpaper is empty', 400);
  }
  const maxBytes = options.maxBytes || MAX_BYTES;
  if (buffer.length > maxBytes) reject('TOO_LARGE', 'Wallpaper is too large', 413);
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ...pngInfo(buffer), bytes: buffer.length };
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return { ...jpegInfo(buffer), bytes: buffer.length };
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { ...webpInfo(buffer), bytes: buffer.length };
  }
  reject('UNSUPPORTED_IMAGE', 'Only PNG, JPEG and WebP wallpapers are supported');
}

module.exports = {
  MAX_BYTES,
  MAX_DIMENSION,
  MAX_PIXELS,
  MIME,
  validateWallpaper,
};
