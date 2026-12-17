'use strict';

const { CODES, FaviconError } = require('./errors');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SOI = Buffer.from([0xff, 0xd8, 0xff]);
const ICO_HEADER = Buffer.from([0x00, 0x00, 0x01, 0x00]);
const JPEG_EOI = Buffer.from([0xff, 0xd9]);

const FORMATS = Object.freeze({
  png: { format: 'png', ext: 'png', mime: 'image/png' },
  ico: { format: 'ico', ext: 'ico', mime: 'image/x-icon' },
  jpg: { format: 'jpg', ext: 'jpg', mime: 'image/jpeg' },
});

function invalid(message = 'Unsupported image content') {
  throw new FaviconError(CODES.UNSUPPORTED_FORMAT, message);
}

function parsePng(buffer) {
  if (buffer.length < 33) return null;
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (buffer.readUInt32BE(8) !== 13) return null;
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const bitDepth = buffer[24];
  const colorType = buffer[25];
  if (![1, 2, 4, 8, 16].includes(bitDepth)) return null;
  if (![0, 2, 3, 4, 6].includes(colorType)) return null;
  if (width < 1 || height < 1) return null;
  return { ...FORMATS.png, width, height };
}

function parseJpeg(buffer) {
  if (buffer.length < 4) return null;
  if (!buffer.subarray(0, 3).equals(JPEG_SOI)) return null;
  // A truncated JPEG without EOI must not be cached.
  if (buffer.lastIndexOf(JPEG_EOI) < 2) return null;

  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    let marker = buffer[offset + 1];
    offset += 2;

    // Standalone markers.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue;
    if (marker === 0xda) return null; // SOS before any SOF

    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;

    const isSof =
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3 ||
      marker === 0xc5 ||
      marker === 0xc6 ||
      marker === 0xc7 ||
      marker === 0xc9 ||
      marker === 0xca ||
      marker === 0xcb ||
      marker === 0xcd ||
      marker === 0xce ||
      marker === 0xcf;

    if (isSof) {
      if (segmentLength < 7 || offset + 7 > buffer.length) return null;
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (width < 1 || height < 1) return null;
      return { ...FORMATS.jpg, width, height };
    }

    offset += segmentLength;
  }
  return null;
}

function parseIco(buffer) {
  if (buffer.length < 6) return null;
  if (!buffer.subarray(0, 4).equals(ICO_HEADER)) return null;
  const count = buffer.readUInt16LE(4);
  if (count < 1 || count > 64) return null;
  if (buffer.length < 6 + count * 16) return null;

  let maxWidth = 0;
  let maxHeight = 0;
  let entries = 0;

  for (let i = 0; i < count; i += 1) {
    const entry = 6 + i * 16;
    const width = buffer[entry] === 0 ? 256 : buffer[entry];
    const height = buffer[entry + 1] === 0 ? 256 : buffer[entry + 1];
    const size = buffer.readUInt32LE(entry + 8);
    const offset = buffer.readUInt32LE(entry + 12);
    if (width < 1 || width > 256 || height < 1 || height > 256) return null;
    if (size < 1 || offset < 6 + count * 16 || offset + size > buffer.length) {
      return null;
    }
    maxWidth = Math.max(maxWidth, width);
    maxHeight = Math.max(maxHeight, height);
    entries += 1;
  }

  if (!entries) return null;
  return { ...FORMATS.ico, width: maxWidth, height: maxHeight };
}

/**
 * Detect a supported format from the actual bytes. Content-Type, URL suffix
 * and file name are deliberately ignored.
 */
function detectFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null;
  return parsePng(buffer) || parseJpeg(buffer) || parseIco(buffer);
}

/**
 * Validate and return canonical format/size metadata.
 * This is a header/structural check, not a full image decode.
 */
function validateImage(buffer, options = {}) {
  const maxBytes = options.maxBytes === undefined ? 256 * 1024 : options.maxBytes;
  const maxDimension = options.maxDimension === undefined ? 4096 : options.maxDimension;

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new FaviconError(CODES.INVALID_IMAGE, 'Image is empty');
  }
  if (buffer.length > maxBytes) {
    throw new FaviconError(CODES.TOO_LARGE, 'Image exceeds the size limit');
  }

  const info = detectFormat(buffer);
  if (!info) invalid();

  if (info.width < 1 || info.height < 1) invalid('Invalid image dimensions');
  if (info.width > maxDimension || info.height > maxDimension) {
    invalid('Image dimensions exceed the limit');
  }

  return {
    format: info.format,
    ext: info.ext,
    mime: info.mime,
    bytes: buffer.length,
    width: info.width,
    height: info.height,
  };
}

function assertSupportedImage(buffer, options) {
  return validateImage(buffer, options);
}

module.exports = {
  FORMATS,
  PNG_SIGNATURE,
  JPEG_SOI,
  ICO_HEADER,
  detectFormat,
  validateImage,
  assertSupportedImage,
};
