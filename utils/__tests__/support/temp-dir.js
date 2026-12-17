'use strict';

/**
 * Test-only temporary directory ownership helper.
 *
 * Not used by application runtime and has no third-party dependencies.
 *
 * Ownership model: every test file creates its own context registry. Directories
 * are registered immediately after mkdtemp succeeds and are only ever removed by
 * the context that created them. Cleanup never uses globs and never throws.
 *
 * TEMP_ROOT is snapshotted at module load (path.resolve(os.tmpdir())) so a
 * relative TMPDIR or a later process.chdir() cannot drift the ownership boundary.
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const TEMP_ROOT = path.resolve(os.tmpdir());
const ALLOWED_PREFIXES = ['flame-favicon-', 'flame-wallpaper-'];
const VERBOSE = process.env.FLAME_TEST_TEMP_LOG === '1';

// Contexts created via createTempContext(); the single exit dispatcher below
// iterates this set. Participation in the set grants no extra deletion power:
// each context still only cleans directories in its own registry.
const contexts = new Set();
let exitHookInstalled = false;

function assertAllowedPrefix(prefix) {
  if (typeof prefix !== 'string' || prefix.length === 0) {
    throw new TypeError('temp prefix must be a non-empty string');
  }
  if (!/^[a-z0-9-]+$/.test(prefix)) {
    throw new TypeError('temp prefix may only contain [a-z0-9-]: ' + prefix);
  }
  if (!ALLOWED_PREFIXES.some((allowed) => prefix.startsWith(allowed))) {
    throw new Error('temp prefix is outside the allowed test namespace: ' + prefix);
  }
}

/**
 * True only for paths that are direct children of the snapshotted TEMP_ROOT,
 * inside the allowed test namespace, existing as a real directory and not a
 * symbolic link. Used as the final ownership/safety gate before removal.
 */
function isOwnedPath(candidate) {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  const resolved = path.resolve(candidate);
  if (resolved === TEMP_ROOT) return false;
  if (path.dirname(resolved) !== TEMP_ROOT) return false;
  const base = path.basename(resolved);
  if (!ALLOWED_PREFIXES.some((allowed) => base.startsWith(allowed))) return false;
  if (base.includes('..') || base.includes(path.sep)) return false;
  let stat;
  try {
    stat = fs.lstatSync(resolved);
  } catch (err) {
    return false;
  }
  return stat.isDirectory() && !stat.isSymbolicLink();
}

function reportFailure(target, reason) {
  console.error('[test-temp] cleanup failed: ' + target + ': ' + reason);
}

function drain(owned) {
  const result = { removed: 0, skipped: 0, failed: 0, failures: [] };
  for (const dir of Array.from(owned)) {
    owned.delete(dir);
    try {
      fs.lstatSync(dir);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        result.skipped += 1;
        if (VERBOSE) console.error('[test-temp] already gone: ' + dir);
        continue;
      }
      result.failed += 1;
      result.failures.push({ path: dir, reason: err && err.code ? err.code : String(err) });
      continue;
    }
    if (!isOwnedPath(dir)) {
      result.failed += 1;
      result.failures.push({ path: dir, reason: 'not an owned temp directory' });
      continue;
    }
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      result.removed += 1;
      if (VERBOSE) console.error('[test-temp] removed: ' + dir);
    } catch (err) {
      result.failed += 1;
      result.failures.push({ path: dir, reason: err && err.code ? err.code : String(err) });
    }
  }
  for (const failure of result.failures) reportFailure(failure.path, failure.reason);
  return result;
}

/**
 * Low-level registry factory (exported for lifecycle tests). It owns no hooks
 * and no global state; the caller is responsible for calling cleanup().
 */
function createRegistry() {
  const owned = new Set();
  return {
    makeTempDir(prefix) {
      assertAllowedPrefix(prefix);
      const dir = fs.mkdtempSync(path.join(TEMP_ROOT, prefix));
      owned.add(path.resolve(dir));
      return dir;
    },
    async makeTempDirAsync(prefix) {
      assertAllowedPrefix(prefix);
      const dir = await fsp.mkdtemp(path.join(TEMP_ROOT, prefix));
      owned.add(path.resolve(dir));
      return dir;
    },
    cleanup() {
      return drain(owned);
    },
    ownedDirs() {
      return Array.from(owned);
    },
  };
}

function ensureExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.once('exit', () => {
    for (const context of contexts) {
      try {
        context.cleanup();
      } catch (err) {
        // Exit handlers must never throw or change the process exit code.
      }
    }
  });
}

/**
 * Create the per-test-file ownership context. Registers one file-level
 * node:test after() hook and participates in the single process exit dispatcher.
 */
function createTempContext(test) {
  if (!test || typeof test.after !== 'function') {
    throw new TypeError('createTempContext requires the node:test module');
  }
  const context = createRegistry();
  contexts.add(context);
  test.after(() => {
    context.cleanup();
  });
  return context;
}

ensureExitHook();

module.exports = {
  createTempContext,
  createRegistry,
  isOwnedPath,
  TEMP_ROOT,
  ALLOWED_PREFIXES,
};
