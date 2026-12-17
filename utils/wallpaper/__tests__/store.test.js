'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const fixtures = require('../../favicon/__tests__/fixtures');
const { saveWallpaper, getWallpaper, readWallpaper, deleteWallpaper } = require('../store');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);

async function tempDir() {
  return temp.makeTempDirAsync('flame-wallpaper-');
}

test('saves, reports and replaces wallpaper atomically', async () => {
  const dir = await tempDir();
  const png = await saveWallpaper(fixtures.PNG_1X1, dir);
  assert.equal(png.format, 'png');
  assert.equal((await getWallpaper(dir)).exists, true);
  assert.equal((await readWallpaper(dir)).info.format, 'png');

  const jpg = await saveWallpaper(fixtures.JPEG_1X1, dir);
  assert.equal(jpg.format, 'jpg');
  const data = await readWallpaper(dir);
  assert.equal(data.info.format, 'jpg');
  assert.deepEqual(await fs.readdir(dir), ['wallpaper.png']); // no temp leak
});

test('delete removes only the fixed wallpaper and tolerates missing', async () => {
  const dir = await tempDir();
  await saveWallpaper(fixtures.PNG_1X1, dir);
  await fs.writeFile(path.join(dir, 'manual.png'), fixtures.PNG_1X1);
  assert.deepEqual(await deleteWallpaper(dir), { exists: false, url: '/uploads/wallpaper.png' });
  assert.equal((await fs.readdir(dir)).includes('manual.png'), true);
  assert.equal((await getWallpaper(dir)).exists, false);
});

test('rejects a symlink wallpaper target and a symlink uploads root', async () => {
  const outside = await tempDir();
  const dir = await tempDir();
  const secret = path.join(outside, 'secret.png');
  await fs.writeFile(secret, fixtures.PNG_1X1);
  await fs.symlink(secret, path.join(dir, 'wallpaper.png'));
  await assert.rejects(saveWallpaper(fixtures.PNG_1X1, dir), (err) => err.code === 'WALLPAPER_WRITE_FAILED');
  await assert.rejects(deleteWallpaper(dir), (err) => err.code === 'WALLPAPER_WRITE_FAILED');
  assert.equal((await fs.readFile(secret)).equals(fixtures.PNG_1X1), true);

  const parent = await tempDir();
  const linkRoot = path.join(parent, 'link');
  const real = await tempDir();
  await fs.symlink(real, linkRoot);
  await assert.rejects(saveWallpaper(fixtures.PNG_1X1, linkRoot), (err) => err.code === 'WALLPAPER_WRITE_FAILED');
});

test('invalid buffer leaves existing wallpaper untouched', async () => {
  const dir = await tempDir();
  const first = await saveWallpaper(fixtures.PNG_1X1, dir);
  await assert.rejects(saveWallpaper(fixtures.SVG, dir), (err) => err.statusCode >= 400);
  const after = await readWallpaper(dir);
  assert.equal(after.info.format, 'png');
  assert.equal(after.info.bytes, first.bytes);
});

test('serializes concurrent replacements', async () => {
  const dir = await tempDir();
  const results = await Promise.all([
    saveWallpaper(fixtures.PNG_1X1, dir),
    saveWallpaper(fixtures.JPEG_1X1, dir),
  ]);
  assert.equal(results.length, 2);
  assert.equal((await getWallpaper(dir)).exists, true);
  assert.equal((await fs.readdir(dir)).filter((n) => n.endsWith('.part')).length, 0);
});
