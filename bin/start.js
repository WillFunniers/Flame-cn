'use strict';

const fs = require('node:fs');
const path = require('node:path');

const APP_UID = 1000;
const APP_GID = 1000;
const MAX_PASSWORD_FILE_BYTES = 64 * 1024;

function fail(message) {
  process.stderr.write(`[startup] ${message}\n`);
  process.exit(1);
}

/**
 * Change ownership without following symlinks. The application runs as root
 * only for this narrow chown/setuid phase; data and the generated public CSS
 * directory must be writable by the unprivileged Node process.
 */
function chownTree(target, uid, gid) {
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch (err) {
    if (err && err.code === 'ENOENT') return;
    throw err;
  }

  // lchown changes the link itself, never its target.
  fs.lchownSync(target, uid, gid);
  if (!stat.isDirectory() || stat.isSymbolicLink()) return;

  for (const name of fs.readdirSync(target)) {
    chownTree(path.join(target, name), uid, gid);
  }
}

function readBoundedFile(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > MAX_PASSWORD_FILE_BYTES) {
    throw new Error('invalid password file');
  }
  return fs.readFileSync(file, 'utf8').replace(/\r?\n$/, '');
}

/**
 * Resolve PASSWORD from an explicit file / Docker secret when PASSWORD itself
 * is absent. This runs before privilege drop so rootful secret permissions can
 * still be read. Values are never logged.
 */
function resolvePassword() {
  if (String(process.env.PASSWORD || '').length > 0) return;

  const explicit = process.env.PASSWORD_FILE;
  if (explicit) {
    try {
      process.env.PASSWORD = readBoundedFile(explicit);
    } catch (err) {
      fail('PASSWORD_FILE could not be read');
    }
    return;
  }

  const candidates = [
    '/run/secrets/PASSWORD',
    '/run/secrets/password',
    '/run/secrets/flame_password',
  ];
  for (const file of candidates) {
    try {
      process.env.PASSWORD = readBoundedFile(file);
      return;
    } catch (err) {
      if (err && err.code === 'ENOENT') continue;
      // A present-but-unreadable password secret is a startup failure rather
      // than a silent fallback to an insecure default.
      fail('PASSWORD secret could not be read');
    }
  }
}

resolvePassword();

if (typeof process.getuid === 'function' && process.getuid() === 0) {
  try {
    fs.mkdirSync('/app/data', { recursive: true });
    chownTree('/app/data', APP_UID, APP_GID);
    chownTree('/app/public', APP_UID, APP_GID);
    process.setgroups([]);
    process.setgid(APP_GID);
    process.setuid(APP_UID);
  } catch (err) {
    fail('could not prepare application directories for the non-root user');
  }

  if (process.getuid() !== APP_UID || process.getgid() !== APP_GID) {
    fail('privilege drop failed');
  }
}

require('../server.js');
