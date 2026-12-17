'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fixtures = require('../../favicon/__tests__/fixtures');
const { validateWallpaper, MAX_BYTES } = require('../format');

function webp1x1() {
  const data = Buffer.from([0x2f, 0, 0, 0, 0]);
  const chunk = Buffer.concat([Buffer.from('VP8L'), Buffer.from([5, 0, 0, 0]), data, Buffer.from([0])]);
  return Buffer.concat([Buffer.from('RIFF'), Buffer.from([18, 0, 0, 0]), Buffer.from('WEBP'), chunk]);
}

test('accepts PNG/JPEG/WebP wallpapers', () => {
  assert.equal(validateWallpaper(fixtures.PNG_1X1).format, 'png');
  assert.equal(validateWallpaper(fixtures.JPEG_1X1).format, 'jpg');
  const webp = validateWallpaper(webp1x1());
  assert.equal(webp.format, 'webp');
  assert.equal(webp.width, 1);
  assert.equal(webp.height, 1);
});

test('rejects SVG/GIF/HTML/JSON and empty payloads', () => {
  for (const buf of [fixtures.SVG, fixtures.GIF, fixtures.HTML, fixtures.JSON, Buffer.alloc(0)]) {
    assert.throws(() => validateWallpaper(buf), (err) => err.statusCode >= 400);
  }
});

test('rejects truncated PNG/JPEG/WebP', () => {
  assert.throws(() => validateWallpaper(fixtures.PNG_1X1.subarray(0, 20)));
  assert.throws(() => validateWallpaper(fixtures.JPEG_1X1.subarray(0, fixtures.JPEG_1X1.length - 2)));
  assert.throws(() => validateWallpaper(webp1x1().subarray(0, 20)));
});

test('rejects oversized files and oversized dimensions', () => {
  assert.throws(
    () => validateWallpaper(Buffer.alloc(MAX_BYTES + 1)),
    (err) => err.code === 'TOO_LARGE' && err.statusCode === 413
  );
  const png = Buffer.from(fixtures.PNG_1X1);
  png.writeUInt32BE(9000, 16);
  assert.throws(() => validateWallpaper(png), (err) => err.code === 'INVALID_IMAGE' && err.statusCode === 413);
});

test('JPEG width/height are not swapped', () => {
  const jpg = Buffer.from(fixtures.JPEG_1X1);
  const sof = jpg.indexOf(Buffer.from([0xff, 0xc0]));
  jpg.writeUInt16BE(368, sof + 5); // height
  jpg.writeUInt16BE(550, sof + 7); // width
  const info = validateWallpaper(jpg);
  assert.equal(info.width, 550);
  assert.equal(info.height, 368);
});
