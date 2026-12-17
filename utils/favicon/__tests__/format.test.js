'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectFormat, validateImage } = require('../format');
const fixtures = require('./fixtures');

test('detects and validates PNG, JPEG and ICO from bytes', () => {
  for (const [name, buffer, ext] of [
    ['png', fixtures.PNG_1X1, 'png'],
    ['jpg', fixtures.JPEG_1X1, 'jpg'],
    ['ico', fixtures.ICO_1X1, 'ico'],
  ]) {
    const info = validateImage(buffer);
    assert.equal(info.format, name);
    assert.equal(info.ext, ext);
    assert.equal(info.width, 1);
    assert.equal(info.height, 1);
    assert.ok(info.bytes > 0);
  }
});

test('detectFormat ignores content-type/extension because it only sees bytes', () => {
  assert.equal(detectFormat(fixtures.PNG_1X1).format, 'png');
  assert.equal(detectFormat(fixtures.JPEG_1X1).format, 'jpg');
  assert.equal(detectFormat(fixtures.ICO_1X1).format, 'ico');
});

test('rejects HTML, JSON, SVG, GIF, WebP and unknown content', () => {
  for (const buffer of [
    fixtures.HTML,
    fixtures.JSON,
    fixtures.SVG,
    fixtures.GIF,
    fixtures.WEBP,
    Buffer.from('definitely not an image'),
  ]) {
    assert.throws(() => validateImage(buffer), (err) => err.code === 'UNSUPPORTED_FORMAT');
  }
});

test('rejects empty, truncated and oversized files', () => {
  assert.throws(() => validateImage(Buffer.alloc(0)), (err) => err.code === 'INVALID_IMAGE');
  assert.throws(
    () => validateImage(fixtures.PNG_1X1.subarray(0, 20)),
    (err) => err.code === 'UNSUPPORTED_FORMAT'
  );
  assert.throws(
    () => validateImage(fixtures.PNG_1X1, { maxBytes: 10 }),
    (err) => err.code === 'TOO_LARGE'
  );
  assert.throws(
    () => validateImage(fixtures.PNG_1X1, { maxDimension: 0 }),
    (err) => err.code === 'INVALID_IMAGE' || err.code === 'UNSUPPORTED_FORMAT'
  );
});

test('rejects a truncated JPEG without EOI', () => {
  const truncated = fixtures.JPEG_1X1.subarray(0, fixtures.JPEG_1X1.length - 2);
  assert.equal(detectFormat(truncated), null);
});

test('ICO zero width/height bytes mean 256, not zero', () => {
  const ico = Buffer.from(fixtures.ICO_1X1);
  ico[6] = 0;
  ico[7] = 0;
  const info = validateImage(ico);
  assert.equal(info.width, 256);
  assert.equal(info.height, 256);
});

test('PNG zero dimensions are rejected', () => {
  const png = Buffer.from(fixtures.PNG_1X1);
  png.writeUInt32BE(0, 16);
  assert.throws(() => validateImage(png), (err) => err.code === 'UNSUPPORTED_FORMAT' || err.code === 'INVALID_IMAGE');
});
