'use strict';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

const JPEG_1X1 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01,
  0x03, 0x11, 0x01,
  0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00,
  0xff, 0xd9,
]);

function ico1x1() {
  const buffer = Buffer.alloc(6 + 16 + 40 + 4 + 4);
  buffer.writeUInt16LE(0, 0);
  buffer.writeUInt16LE(1, 2);
  buffer.writeUInt16LE(1, 4);
  buffer[6] = 1;
  buffer[7] = 1;
  buffer.writeUInt16LE(1, 10);
  buffer.writeUInt16LE(32, 12);
  buffer.writeUInt32LE(48, 14);
  buffer.writeUInt32LE(22, 18);
  buffer.writeUInt32LE(40, 22);
  buffer.writeInt32LE(1, 26);
  buffer.writeInt32LE(2, 30);
  buffer.writeUInt16LE(1, 34);
  buffer.writeUInt16LE(32, 36);
  buffer.writeUInt32LE(4, 42);
  return buffer;
}

const HTML = Buffer.from('<!DOCTYPE html><html><body>not an image</body></html>');
const JSON_BUF = Buffer.from('{"success":false}');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>');
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x1a, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 '),
  Buffer.alloc(16),
]);

module.exports = {
  PNG_1X1,
  JPEG_1X1,
  ICO_1X1: ico1x1(),
  HTML,
  JSON: JSON_BUF,
  SVG,
  GIF,
  WEBP,
};
