'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { put, cleanup, resolveCachePath, AUTO_ICON_RE } = require('../cache');
const fixtures = require('./fixtures');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);

async function tempDir() {
  return temp.makeTempDirAsync('flame-favicon-cache-');
}

function hashOf(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

test('put writes a hashed cache file and returns a relative icon', async () => {
  const dir = await tempDir();
  const result = await put(fixtures.PNG_1X1, { dir });
  assert.match(result.icon, AUTO_ICON_RE);
  assert.equal(result.icon, `favicons/${result.hash}.png`);
  assert.equal(result.hash, hashOf(fixtures.PNG_1X1));
  assert.equal(result.format, 'png');
  const stat = await fs.stat(path.join(dir, `${result.hash}.png`));
  assert.equal(stat.size, fixtures.PNG_1X1.length);
});

test('duplicate content is deduplicated to one file', async () => {
  const dir = await tempDir();
  const a = await put(fixtures.PNG_1X1, { dir });
  const b = await put(Buffer.from(fixtures.PNG_1X1), { dir });
  assert.equal(a.icon, b.icon);
  const files = (await fs.readdir(dir)).filter((name) => name.endsWith('.png'));
  assert.equal(files.length, 1);
});

test('concurrent writes of the same content leave one valid file and no parts', async () => {
  const dir = await tempDir();
  const results = await Promise.all(
    Array.from({ length: 6 }, () => put(fixtures.ICO_1X1, { dir }))
  );
  assert.equal(new Set(results.map((r) => r.icon)).size, 1);
  const files = (await fs.readdir(dir)).filter((name) => !name.startsWith('.'));
  assert.equal(files.length, 1);
  const tmp = await fs.readdir(path.join(dir, '.tmp')).catch(() => []);
  assert.deepEqual(tmp.filter((name) => name.endsWith('.part')), []);
});

test('invalid content never reaches the cache', async () => {
  const dir = await tempDir();
  await assert.rejects(
    put(fixtures.HTML, { dir }),
    (err) => err.code === 'UNSUPPORTED_FORMAT'
  );
  const files = await fs.readdir(dir).catch(() => []);
  assert.deepEqual(files, []);
});

test('resolveCachePath rejects traversal, encoded and non-auto values', () => {
  assert.throws(
    () => resolveCachePath('favicons/../../data/db.sqlite'),
    (err) => err.code === 'INVALID_CACHE_PATH'
  );
  assert.throws(
    () => resolveCachePath('/favicons/abcdef.png'),
    (err) => err.code === 'INVALID_CACHE_PATH'
  );
  assert.throws(
    () => resolveCachePath('favicons/abc.png'),
    (err) => err.code === 'INVALID_CACHE_PATH'
  );
  assert.throws(
    () => resolveCachePath('https://example.com/favicon.png'),
    (err) => err.code === 'INVALID_CACHE_PATH'
  );
});

test('refuses to reuse a symlink at the cache destination', async () => {
  const dir = await tempDir();
  const outside = path.join(await tempDir(), 'outside.bin');
  await fs.writeFile(outside, fixtures.PNG_1X1);
  const hash = hashOf(fixtures.PNG_1X1);
  await fs.symlink(outside, path.join(dir, `${hash}.png`));
  await assert.rejects(
    put(fixtures.PNG_1X1, { dir }),
    (err) => err.code === 'CACHE_WRITE_FAILED'
  );
});

test('cleanup is dry-run by default and only targets strict auto names', async () => {
  const dir = await tempDir();
  const old = await put(fixtures.PNG_1X1, { dir });
  const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  await fs.utimes(path.join(dir, `${old.hash}.png`), oldDate, oldDate);

  await fs.writeFile(path.join(dir, 'manual-icon.png'), fixtures.PNG_1X1);
  await fs.writeFile(path.join(dir, 'notes.txt'), 'keep');

  const result = await cleanup({ dir, dryRun: true, referencedIcons: [], now: Date.now() });
  assert.equal(result.dryRun, true);
  assert.equal(result.wouldDelete.length, 1);
  assert.equal(result.wouldDelete[0].name, `${old.hash}.png`);
  assert.equal((await fs.readdir(dir)).includes(`${old.hash}.png`), true);
  assert.equal((await fs.readdir(dir)).includes('manual-icon.png'), true);
  assert.equal((await fs.readdir(dir)).includes('notes.txt'), true);
});

test('cleanup keeps referenced files, deletes only unreferenced and never deletes manual files', async () => {
  const dir = await tempDir();
  const keep = await put(fixtures.PNG_1X1, { dir });
  const remove = await put(fixtures.ICO_1X1, { dir });
  const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  await fs.utimes(path.join(dir, `${keep.hash}.png`), oldDate, oldDate);
  await fs.utimes(path.join(dir, `${remove.hash}.ico`), oldDate, oldDate);
  await fs.writeFile(path.join(dir, 'manual-icon.png'), fixtures.PNG_1X1);

  const result = await cleanup({
    dir,
    dryRun: false,
    referencedIcons: [keep.icon, 'favicons/../../data/db.sqlite'],
    now: Date.now(),
  });
  assert.deepEqual(result.deleted, [`${remove.hash}.ico`]);
  const files = await fs.readdir(dir);
  assert.equal(files.includes(`${keep.hash}.png`), true);
  assert.equal(files.includes(`${remove.hash}.ico`), false);
  assert.equal(files.includes('manual-icon.png'), true);
});

test('cleanup ignores symlinks and stale tmp files are removed only with dryRun=false', async () => {
  const dir = await tempDir();
  await fs.mkdir(path.join(dir, '.tmp'), { recursive: true });
  const outside = path.join(await tempDir(), 'outside.bin');
  await fs.writeFile(outside, 'outside');
  const hash = 'a'.repeat(64);
  await fs.symlink(outside, path.join(dir, `${hash}.png`));
  const oldDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  await fs.utimes(path.join(dir, `${hash}.png`), oldDate, oldDate);
  await fs.writeFile(path.join(dir, '.tmp', 'old.part'), 'x');
  await fs.utimes(path.join(dir, '.tmp', 'old.part'), oldDate, oldDate);

  const result = await cleanup({ dir, dryRun: false, referencedIcons: [], now: Date.now() });
  assert.equal(result.deleted.includes(`${hash}.png`), false);
  assert.equal((await fs.readdir(dir)).includes(`${hash}.png`), true);
  assert.equal((await fs.readdir(path.join(dir, '.tmp'))).includes('old.part'), false);
});

test('cleanup caps only unreferenced files and never deletes referenced ones', async () => {
  const dir = await tempDir();
  const keep = await put(fixtures.PNG_1X1, { dir });
  const remove = await put(fixtures.ICO_1X1, { dir });
  const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  await fs.utimes(path.join(dir, `${keep.hash}.png`), oldDate, oldDate);
  await fs.utimes(path.join(dir, `${remove.hash}.ico`), oldDate, oldDate);

  const result = await cleanup({
    dir,
    dryRun: false,
    referencedIcons: [keep.icon],
    now: Date.now(),
    retentionMs: 365 * 24 * 60 * 60 * 1000,
    maxBytes: 1,
    maxFiles: 1,
  });
  assert.deepEqual(result.deleted, [`${remove.hash}.ico`]);
  assert.equal((await fs.readdir(dir)).includes(`${keep.hash}.png`), true);
});

test('cleanup on a missing directory returns an empty result', async () => {
  const dir = path.join(await tempDir(), 'missing');
  const result = await cleanup({ dir, dryRun: true });
  assert.equal(result.scannedFiles, 0);
  assert.deepEqual(result.wouldDelete, []);
});

test('rejects a symlinked cache root for writes and cleanup', async () => {
  const real = await tempDir();
  const parent = await tempDir();
  const root = path.join(parent, 'favicons');
  await fs.symlink(real, root);
  await assert.rejects(
    put(fixtures.PNG_1X1, { dir: root }),
    (err) => err.code === 'CACHE_WRITE_FAILED'
  );
  await assert.rejects(
    cleanup({ dir: root, dryRun: true }),
    (err) => err.code === 'CACHE_WRITE_FAILED'
  );
});

test('cache directory creation/write failure is reported and leaves no final file', async () => {
  const parent = await tempDir();
  const dir = path.join(parent, 'not-a-directory');
  await fs.writeFile(dir, 'x');
  await assert.rejects(
    put(fixtures.PNG_1X1, { dir }),
    (err) => err.code === 'CACHE_WRITE_FAILED'
  );
  const stat = await fs.lstat(dir);
  assert.equal(stat.isFile(), true);
});

test('cleanup refuses a symlinked .tmp directory and never deletes its target', async () => {
  const dir = await tempDir();
  const outside = await tempDir();
  const victim = path.join(outside, 'victim.part');
  await fs.writeFile(victim, 'do not delete');
  const oldDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  await fs.utimes(victim, oldDate, oldDate);
  await fs.symlink(outside, path.join(dir, '.tmp'));
  const result = await cleanup({ dir, dryRun: false, referencedIcons: [], now: Date.now() });
  assert.equal(result.deletedTmp.includes('victim.part'), false);
  assert.equal((await fs.readFile(victim, 'utf8')), 'do not delete');
  assert.equal(result.failures.some((f) => f.file === '.tmp'), true);
});

test('enforces total byte/file quota with CACHE_FULL and keeps existing files', async () => {
  const dir = await tempDir();
  const first = await put(fixtures.PNG_1X1, { dir });
  const before = await fs.readdir(dir);
  await assert.rejects(
    put(fixtures.ICO_1X1, { dir, maxTotalBytes: fixtures.PNG_1X1.length + 10 }),
    (err) => err.code === 'CACHE_FULL'
  );
  const after = await fs.readdir(dir);
  assert.deepEqual(after.sort(), before.sort());
  assert.equal(after.includes(`${first.hash}.png`), true);

  const dir2 = await tempDir();
  await put(fixtures.PNG_1X1, { dir: dir2, maxFiles: 1 });
  await assert.rejects(
    put(fixtures.ICO_1X1, { dir: dir2, maxFiles: 1 }),
    (err) => err.code === 'CACHE_FULL'
  );
});

test('dry-run reports projected after-state without deleting', async () => {
  const dir = await tempDir();
  const old = await put(fixtures.PNG_1X1, { dir });
  const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  await fs.utimes(path.join(dir, `${old.hash}.png`), oldDate, oldDate);
  const result = await cleanup({ dir, dryRun: true, referencedIcons: [], now: Date.now() });
  assert.equal(result.wouldDelete.length, 1);
  assert.equal(result.projectedFilesAfter, 0);
  assert.equal(result.projectedBytesAfter, 0);
  assert.equal(result.totalFilesAfter, 1);
  assert.equal((await fs.readdir(dir)).includes(`${old.hash}.png`), true);
});

test('repairs a same-size corrupted cache entry instead of reusing it', async () => {
  const dir = await tempDir();
  const first = await put(fixtures.PNG_1X1, { dir });
  const file = path.join(dir, `${first.hash}.png`);
  const corrupted = Buffer.from(fixtures.PNG_1X1);
  corrupted[10] ^= 0xff;
  await fs.writeFile(file, corrupted);
  const second = await put(fixtures.PNG_1X1, { dir });
  assert.equal(second.icon, first.icon);
  const repaired = await fs.readFile(file);
  assert.equal(crypto.createHash('sha256').update(repaired).digest('hex'), first.hash);
});

test('serializes concurrent quota checks: no more than maxFiles can win', async () => {
  const dir = await tempDir();
  const buffers = Array.from({ length: 20 }, (_, i) => {
    const b = Buffer.from(fixtures.PNG_1X1);
    b[40] ^= i + 1; // still a structurally valid PNG; unique content hash
    return b;
  });
  const results = await Promise.allSettled(
    buffers.map((buffer) => put(buffer, { dir, maxFiles: 1 }))
  );
  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 19);
  for (const r of rejected) assert.equal(r.reason.code, 'CACHE_FULL');
  const files = (await fs.readdir(dir)).filter((n) => !n.startsWith('.'));
  assert.equal(files.length, 1);
});
