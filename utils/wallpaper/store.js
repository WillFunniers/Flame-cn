'use strict';

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { WallpaperError } = require('./errors');
const { validateWallpaper, MAX_BYTES } = require('./format');

const UPLOADS_DIR = path.join(__dirname, '../../data/uploads');
const FILENAME = 'wallpaper.png';
const URL_PATH = '/uploads/wallpaper.png';

let writeTail = Promise.resolve();
function withWriteLock(task) {
  const run = writeTail.then(task, task);
  writeTail = run.then(() => undefined, () => undefined);
  return run;
}

function wallpaperPath(dir = UPLOADS_DIR) {
  return path.join(path.resolve(dir), FILENAME);
}

async function ensureRealDirectory(dir) {
  const root = path.resolve(dir);
  let stat;
  try {
    stat = await fsp.lstat(root);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      await fsp.mkdir(root, { recursive: true, mode: 0o755 });
      stat = await fsp.lstat(root);
    } else {
      throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Could not access uploads directory', 500);
    }
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Uploads directory is not a real directory', 500);
  }
  return root;
}

function publicInfo(info, version) {
  return {
    exists: true,
    url: URL_PATH,
    format: info.format,
    mime: info.mime,
    bytes: info.bytes,
    width: info.width,
    height: info.height,
    version,
  };
}

async function getWallpaper(dir = UPLOADS_DIR) {
  const file = wallpaperPath(dir);
  let stat;
  try {
    stat = await fsp.lstat(file);
  } catch (err) {
    if (err && err.code === 'ENOENT') return { exists: false, url: URL_PATH };
    throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Could not inspect wallpaper', 500);
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) {
    return { exists: false, url: URL_PATH };
  }
  try {
    const buffer = await fsp.readFile(file);
    const info = validateWallpaper(buffer);
    return publicInfo(info, Math.floor(stat.mtimeMs));
  } catch (err) {
    // A corrupted legacy/manual wallpaper is treated as absent; reset can
    // remove it, and the static route will not serve it.
    return { exists: false, url: URL_PATH };
  }
}

async function readWallpaper(dir = UPLOADS_DIR) {
  const file = wallpaperPath(dir);
  let stat;
  try {
    stat = await fsp.lstat(file);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Could not inspect wallpaper', 500);
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) return null;
  try {
    const buffer = await fsp.readFile(file);
    return { buffer, info: validateWallpaper(buffer), version: Math.floor(stat.mtimeMs) };
  } catch (err) {
    return null;
  }
}

async function saveWallpaper(buffer, dir = UPLOADS_DIR) {
  const info = validateWallpaper(buffer);
  return withWriteLock(async () => {
    const root = await ensureRealDirectory(dir);
    const file = wallpaperPath(root);
    let existing;
    try {
      existing = await fsp.lstat(file);
    } catch (err) {
      if (err && err.code !== 'ENOENT') {
        throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Could not inspect wallpaper', 500);
      }
    }
    if (existing && (!existing.isFile() || existing.isSymbolicLink())) {
      throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Invalid wallpaper target', 500);
    }

    const tmp = path.join(root, `.wallpaper-${process.pid}-${crypto.randomBytes(8).toString('hex')}.part`);
    let handle;
    try {
      handle = await fsp.open(tmp, 'wx', 0o644);
      await handle.writeFile(buffer);
      await handle.sync();
      await handle.close();
      handle = null;
      await fsp.rename(tmp, file);
    } catch (err) {
      if (handle) {
        try { await handle.close(); } catch (_) { /* ignore */ }
      }
      try { await fsp.unlink(tmp); } catch (_) { /* ignore */ }
      throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Could not write wallpaper', 500);
    }
    const stat = await fsp.lstat(file);
    return publicInfo(info, Math.floor(stat.mtimeMs));
  });
}

async function deleteWallpaper(dir = UPLOADS_DIR) {
  return withWriteLock(async () => {
    const file = wallpaperPath(dir);
    let stat;
    try {
      stat = await fsp.lstat(file);
    } catch (err) {
      if (err && err.code === 'ENOENT') return { exists: false, url: URL_PATH };
      throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Could not inspect wallpaper', 500);
    }
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Invalid wallpaper target', 500);
    }
    try {
      await fsp.unlink(file);
    } catch (err) {
      throw new WallpaperError('WALLPAPER_WRITE_FAILED', 'Could not remove wallpaper', 500);
    }
    return { exists: false, url: URL_PATH };
  });
}

module.exports = {
  UPLOADS_DIR,
  FILENAME,
  URL_PATH,
  wallpaperPath,
  getWallpaper,
  readWallpaper,
  saveWallpaper,
  deleteWallpaper,
};
