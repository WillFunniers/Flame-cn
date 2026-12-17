'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { CODES, FaviconError, errorCode } = require('./errors');
const { validateImage } = require('./format');

const CACHE_DIR = path.join(__dirname, '../../data/uploads/favicons');
const AUTO_ICON_PREFIX = 'favicons/';
const AUTO_ICON_RE = /^favicons\/([a-f0-9]{64})\.(png|ico|jpg)$/;
const CACHE_FILE_RE = /^([a-f0-9]{64})\.(png|ico|jpg)$/;
const TMP_DIR = '.tmp';
const DEFAULT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_FILES = 2000;

function isAutoIcon(icon) {
  return typeof icon === 'string' && AUTO_ICON_RE.test(icon);
}

function cacheFilename(hash, ext) {
  return `${hash}.${ext}`;
}

/**
 * Resolve an auto-cache icon value to a filesystem path, enforcing the exact
 * namespace and containment. Never accepts user-controlled paths.
 */
function resolveCachePath(icon, dir = CACHE_DIR) {
  if (!isAutoIcon(icon)) {
    throw new FaviconError(CODES.INVALID_CACHE_PATH, 'Invalid favicon cache path');
  }
  const filename = icon.slice(AUTO_ICON_PREFIX.length);
  if (!CACHE_FILE_RE.test(filename)) {
    throw new FaviconError(CODES.INVALID_CACHE_PATH, 'Invalid favicon cache path');
  }
  const root = path.resolve(dir);
  const resolved = path.resolve(root, filename);
  if (resolved !== path.join(root, filename) || !resolved.startsWith(root + path.sep)) {
    throw new FaviconError(CODES.INVALID_CACHE_PATH, 'Invalid favicon cache path');
  }
  return { path: resolved, filename, root };
}

function randomSuffix() {
  return `${process.pid}-${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
}


/**
 * Ensure the cache root is a real directory, not a symlink. Intermediate
 * symlinks could otherwise redirect writes/GC outside the data directory.
 */
async function assertSafeCacheRoot(dir, options = {}) {
  const root = path.resolve(dir);
  if (options.create) {
    await fsp.mkdir(root, { recursive: true, mode: 0o755 });
  }
  let stat;
  try {
    stat = await fsp.lstat(root);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Favicon cache directory does not exist', { causeCode: errorCode(err) });
    }
    throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Could not inspect favicon cache directory', { causeCode: errorCode(err) });
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Invalid favicon cache directory');
  }
  return root;
}


/**
 * Measure strict auto-cache files only. Manual uploads and unknown files are
 * intentionally excluded from quota accounting.
 */
async function measureCache(dir) {
  const root = path.resolve(dir);
  let entries;
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return { files: 0, bytes: 0 };
    throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Could not inspect favicon cache', { causeCode: errorCode(err) });
  }
  let files = 0;
  let bytes = 0;
  for (const entry of entries) {
    if (!entry.isFile() || !CACHE_FILE_RE.test(entry.name)) continue;
    try {
      const stat = await fsp.lstat(path.join(root, entry.name));
      if (!stat.isFile() || stat.isSymbolicLink()) continue;
      files += 1;
      bytes += stat.size;
    } catch (_) {
      // A racing GC may remove a file between readdir and lstat; ignore it.
    }
  }
  return { files, bytes };
}

let putTail = Promise.resolve();

/** Serialize the measure -> quota -> write sequence within this process. */
function withPutLock(task) {
  const run = putTail.then(task, task);
  putTail = run.then(() => undefined, () => undefined);
  return run;
}

async function lstatOrNull(file) {
  try {
    return await fsp.lstat(file);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Validate bytes and store them under data/uploads/favicons/<sha256>.<ext>.
 * The returned icon value is a relative path suitable for bookmarks.icon.
 */
async function put(buffer, options = {}) {
  const dir = options.dir || CACHE_DIR;
  const info = validateImage(buffer, {
    maxBytes: options.maxBytes || 256 * 1024,
    maxDimension: options.maxDimension || 4096,
  });
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const filename = cacheFilename(hash, info.ext);
  const root = path.resolve(dir);
  const dest = path.join(root, filename);

  if (!dest.startsWith(root + path.sep)) {
    throw new FaviconError(CODES.INVALID_CACHE_PATH, 'Invalid favicon cache path');
  }

  try {
    await assertSafeCacheRoot(root, { create: true });
  } catch (err) {
    if (err instanceof FaviconError) throw err;
    throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Could not create favicon cache directory', { causeCode: errorCode(err) });
  }

  return withPutLock(async () => {
  const existing = await lstatOrNull(dest);
  if (existing) {
    if (!existing.isFile() || existing.isSymbolicLink()) {
      throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Invalid favicon cache entry');
    }
    if (existing.size === buffer.length) {
      // Same size is not enough: verify the bytes actually hash to the name.
      // This repairs a same-size corrupt/tampered cache entry.
      let existingHash = null;
      try {
        existingHash = crypto.createHash('sha256').update(await fsp.readFile(dest)).digest('hex');
      } catch (_) {
        existingHash = null;
      }
      if (existingHash === hash) {
        return {
          icon: AUTO_ICON_PREFIX + filename,
          path: dest,
          hash,
          cached: true,
          ...info,
        };
      }
    }
  }

  const maxTotalBytes = options.maxTotalBytes === undefined ? DEFAULT_MAX_BYTES : Number(options.maxTotalBytes);
  const maxFiles = options.maxFiles === undefined ? DEFAULT_MAX_FILES : Number(options.maxFiles);
  const usage = await measureCache(root);
  if (usage.files >= maxFiles || usage.bytes + buffer.length > maxTotalBytes) {
    throw new FaviconError(CODES.CACHE_FULL, 'Favicon cache is full', { statusCode: 507 });
  }
  try {
    const fsStat = await fsp.statfs(root);
    const free = Number(fsStat.bavail) * Number(fsStat.bsize);
    if (Number.isFinite(free) && free < buffer.length + 1024 * 1024) {
      throw new FaviconError(CODES.CACHE_FULL, 'Favicon cache has insufficient disk space', { statusCode: 507 });
    }
  } catch (err) {
    if (err instanceof FaviconError) throw err;
    // statfs is not available on every runtime/filesystem; quota above still applies.
  }

  const tmpDir = path.join(root, TMP_DIR);
  try {
    await assertSafeCacheRoot(tmpDir, { create: true });
  } catch (err) {
    if (err instanceof FaviconError) throw err;
    throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Could not create favicon temp directory', { causeCode: errorCode(err) });
  }

  const tmp = path.join(tmpDir, `${filename}.${randomSuffix()}.part`);
  let handle;
  try {
    handle = await fsp.open(tmp, 'wx', 0o644);
    await handle.writeFile(buffer);
    await handle.sync();
    await handle.close();
    handle = null;
    await fsp.rename(tmp, dest);
  } catch (err) {
    if (handle) {
      try { await handle.close(); } catch (_) { /* ignore */ }
    }
    try { await fsp.unlink(tmp); } catch (_) { /* ignore */ }
    throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Could not write favicon cache file', { causeCode: errorCode(err) });
  }

  return {
    icon: AUTO_ICON_PREFIX + filename,
    path: dest,
    hash,
    cached: false,
    ...info,
  };
  });
}

/**
 * Remove only unreferenced, strictly named auto-cache files.
 * Defaults to dry-run; callers must opt in to deletions.
 */
async function cleanup(options = {}) {
  const dir = path.resolve(options.dir || CACHE_DIR);
  const now = options.now === undefined ? Date.now() : Number(options.now);
  const retentionMs = options.retentionMs === undefined
    ? DEFAULT_RETENTION_MS
    : Number(options.retentionMs);
  const maxBytes = options.maxBytes === undefined ? DEFAULT_MAX_BYTES : Number(options.maxBytes);
  const maxFiles = options.maxFiles === undefined ? DEFAULT_MAX_FILES : Number(options.maxFiles);
  const dryRun = options.dryRun !== false; // default true
  const referencedIcons = Array.isArray(options.referencedIcons) ? options.referencedIcons : [];

  const result = {
    dryRun,
    dir,
    scannedFiles: 0,
    referencedFiles: 0,
    wouldDelete: [],
    deleted: [],
    wouldDeleteTmp: [],
    deletedTmp: [],
    failures: [],
    totalBytesBefore: 0,
    totalBytesAfter: 0,
    totalFilesBefore: 0,
    totalFilesAfter: 0,
  };

  let entries;
  try {
    const stat = await fsp.lstat(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Invalid favicon cache directory');
    }
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return result;
    if (err instanceof FaviconError) throw err;
    throw new FaviconError(CODES.CACHE_WRITE_FAILED, 'Could not read favicon cache directory', { causeCode: errorCode(err) });
  }

  const referenced = new Set();
  for (const icon of referencedIcons) {
    if (isAutoIcon(icon)) {
      referenced.add(icon.slice(AUTO_ICON_PREFIX.length));
    }
  }
  result.referencedFiles = referenced.size;

  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const match = CACHE_FILE_RE.exec(entry.name);
    if (!match) continue;
    const fullPath = path.join(dir, entry.name);
    // Containment is redundant here because entry.name came from readdir, but
    // keep the invariant explicit.
    if (!path.resolve(fullPath).startsWith(dir + path.sep)) continue;
    let stat;
    try {
      stat = await fsp.lstat(fullPath);
    } catch (err) {
      result.failures.push({ file: entry.name, error: err.code || err.message });
      continue;
    }
    if (!stat.isFile() || stat.isSymbolicLink()) continue;
    result.scannedFiles += 1;
    result.totalBytesBefore += stat.size;
    files.push({ name: entry.name, path: fullPath, size: stat.size, mtimeMs: stat.mtimeMs });
  }

  result.totalFilesBefore = files.length;

  const unreferenced = files.filter((file) => !referenced.has(file.name));
  const deleteSet = new Map();

  for (const file of unreferenced) {
    if (file.mtimeMs < now - retentionMs) {
      deleteSet.set(file.name, file);
    }
  }

  // Enforce caps by deleting the oldest unreferenced entries first. Referenced
  // files are never candidates, even if the cache is over the limit.
  const keepBytes = () => {
    const removed = new Set(deleteSet.keys());
    return files
      .filter((file) => !removed.has(file.name))
      .reduce((sum, file) => sum + file.size, 0);
  };
  const keepFiles = () => {
    const removed = new Set(deleteSet.keys());
    return files.filter((file) => !removed.has(file.name)).length;
  };

  const oldest = unreferenced
    .filter((file) => !deleteSet.has(file.name))
    .sort((a, b) => a.mtimeMs - b.mtimeMs);

  for (const file of oldest) {
    if (keepBytes() <= maxBytes && keepFiles() <= maxFiles) break;
    deleteSet.set(file.name, file);
  }

  result.wouldDelete = [...deleteSet.values()]
    .map((file) => ({ name: file.name, size: file.size, mtimeMs: file.mtimeMs }))
    .sort((a, b) => a.mtimeMs - b.mtimeMs);

  if (!dryRun) {
    for (const file of deleteSet.values()) {
      try {
        // Re-check that the resolved path is still inside the cache dir and is
        // a regular file (never follow/replace a symlink).
        const stat = await fsp.lstat(file.path);
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
        if (!path.resolve(file.path).startsWith(dir + path.sep)) continue;
        await fsp.unlink(file.path);
        result.deleted.push(file.name);
      } catch (err) {
        result.failures.push({ file: file.name, error: err.code || err.message });
      }
    }
  }

  // Stale temporary files: only `.part` files older than one day, in `.tmp`.
  const tmpDir = path.join(dir, TMP_DIR);
  let tmpEntries = [];
  try {
    const tmpStat = await fsp.lstat(tmpDir);
    if (!tmpStat.isDirectory() || tmpStat.isSymbolicLink()) {
      result.failures.push({ file: TMP_DIR, error: 'INVALID_TMP_DIR' });
    } else {
      tmpEntries = await fsp.readdir(tmpDir, { withFileTypes: true });
    }
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      result.failures.push({ file: TMP_DIR, error: err.code || err.message });
    }
  }
  for (const entry of tmpEntries) {
    if (!entry.isFile() || !entry.name.endsWith('.part')) continue;
    const fullPath = path.join(tmpDir, entry.name);
    let stat;
    try {
      stat = await fsp.lstat(fullPath);
    } catch (err) {
      result.failures.push({ file: path.join(TMP_DIR, entry.name), error: err.code || err.message });
      continue;
    }
    if (!stat.isFile() || stat.isSymbolicLink()) continue;
    if (stat.mtimeMs < now - 24 * 60 * 60 * 1000) {
      result.wouldDeleteTmp.push(entry.name);
      if (!dryRun) {
        try {
          await fsp.unlink(fullPath);
          result.deletedTmp.push(entry.name);
        } catch (err) {
          result.failures.push({ file: path.join(TMP_DIR, entry.name), error: err.code || err.message });
        }
      }
    }
  }

  const deletedSet = new Set(result.deleted);
  const remaining = files.filter((file) => !deletedSet.has(file.name));
  result.totalBytesAfter = remaining.reduce((sum, file) => sum + file.size, 0);
  result.totalFilesAfter = remaining.length;

  // Projection is useful for dry-run reporting; total*After remains the actual
  // on-disk state after this call.
  const projected = files.filter((file) => !deleteSet.has(file.name));
  result.projectedBytesAfter = projected.reduce((sum, file) => sum + file.size, 0);
  result.projectedFilesAfter = projected.length;

  return result;
}

async function ensureCacheDir(dir = CACHE_DIR) {
  return assertSafeCacheRoot(dir, { create: true });
}

module.exports = {
  CACHE_DIR,
  AUTO_ICON_PREFIX,
  AUTO_ICON_RE,
  CACHE_FILE_RE,
  TMP_DIR,
  DEFAULT_RETENTION_MS,
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_FILES,
  isAutoIcon,
  resolveCachePath,
  measureCache,
  put,
  cleanup,
  ensureCacheDir,
  assertSafeCacheRoot,
};
