'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const {
  createRegistry,
  isOwnedPath,
  TEMP_ROOT,
} = require('./temp-dir');

const FIXTURES = path.join(__dirname, 'fixtures');
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

// Harness-owned scratch dirs (never created through the helper) so the tests can
// simulate "another process / unregistered directory" and clean them reliably.
const harnessDirs = new Set();

function makeHarnessDir(label) {
  const dir = fs.mkdtempSync(path.join(TEMP_ROOT, 'flame-test-support-' + label + '-'));
  harnessDirs.add(dir);
  return dir;
}

function rmDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (err) {
    // best effort for test harness scratch dirs
  }
}

function entries(dir) {
  try {
    return fs.readdirSync(dir).sort();
  } catch (err) {
    return [];
  }
}

function captureConsoleError(fn) {
  const original = console.error;
  const lines = [];
  console.error = (...args) => lines.push(args.join(' '));
  try {
    fn();
  } finally {
    console.error = original;
  }
  return lines;
}

test.after(() => {
  for (const dir of harnessDirs) rmDir(dir);
  harnessDirs.clear();
});

// ---------------------------------------------------------------------------
// Unit tests: registry ownership and safety gates
// ---------------------------------------------------------------------------

test('creates a directory under the snapshotted TEMP_ROOT and cleans it', () => {
  const ctx = createRegistry();
  const dir = ctx.makeTempDir('flame-favicon-unit-');
  assert.equal(path.dirname(path.resolve(dir)), TEMP_ROOT);
  assert.equal(isOwnedPath(dir), true);
  const result = ctx.cleanup();
  assert.equal(result.removed, 1);
  assert.equal(fs.existsSync(dir), false);
});

test('async creation is registered and cleaned too', async () => {
  const ctx = createRegistry();
  const dir = await ctx.makeTempDirAsync('flame-wallpaper-unit-');
  assert.equal(isOwnedPath(dir), true);
  const result = ctx.cleanup();
  assert.equal(result.removed, 1);
  assert.equal(fs.existsSync(dir), false);
});

test('enforces the allowed test namespace for prefixes', () => {
  const ctx = createRegistry();
  assert.throws(() => ctx.makeTempDir('other-prefix-'), /outside the allowed test namespace/);
  assert.throws(() => ctx.makeTempDir('flame-favicon-UPPER'), /may only contain/);
  assert.throws(() => ctx.makeTempDir(''), TypeError);
  const dir = ctx.makeTempDir('flame-favicon-namespace-');
  assert.ok(dir);
  ctx.cleanup();
});

test('never removes directories it did not register', () => {
  const outsider = makeHarnessDir('outsider');
  fs.writeFileSync(path.join(outsider, 'keep.txt'), 'other process');
  const ctx = createRegistry();
  const own = ctx.makeTempDir('flame-favicon-cleanup-');
  const result = ctx.cleanup();
  assert.equal(result.removed, 1);
  assert.equal(fs.existsSync(own), false);
  assert.equal(fs.existsSync(outsider), true);
  assert.equal(fs.readFileSync(path.join(outsider, 'keep.txt'), 'utf8'), 'other process');
});

test('is idempotent and tolerates already-missing directories', () => {
  const ctx = createRegistry();
  const dir = ctx.makeTempDir('flame-favicon-idempotent-');
  fs.rmSync(dir, { recursive: true, force: true });
  const first = ctx.cleanup();
  assert.deepEqual([first.removed, first.skipped, first.failed], [0, 1, 0]);
  const second = ctx.cleanup();
  assert.deepEqual([second.removed, second.skipped, second.failed], [0, 0, 0]);
});

test('refuses a registered path replaced by a symlink and keeps the target intact', () => {
  const outside = makeHarnessDir('symlink-target');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'DO-NOT-DELETE');
  const ctx = createRegistry();
  const dir = ctx.makeTempDir('flame-favicon-symlink-');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.symlinkSync(outside, dir);
  let result;
  captureConsoleError(() => {
    result = ctx.cleanup();
  });
  assert.equal(result.removed, 0);
  assert.equal(result.failed, 1);
  assert.equal(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), 'DO-NOT-DELETE');
  fs.unlinkSync(dir);
});

test('rejects traversal, non-child and root paths', () => {
  assert.equal(isOwnedPath(TEMP_ROOT), false);
  assert.equal(isOwnedPath('/etc/passwd'), false);
  assert.equal(isOwnedPath(TEMP_ROOT + '/flame-favicon-a/../../etc/passwd'), false);
  assert.equal(isOwnedPath(TEMP_ROOT + '/not-our-namespace'), false);
  assert.equal(isOwnedPath(''), false);
  assert.equal(isOwnedPath(null), false);
});

test('cleanup failures are reported, never thrown, and keep test results intact', () => {
  const ctx = createRegistry();
  const dir = ctx.makeTempDir('flame-favicon-failure-');
  const originalRm = fs.rmSync;
  let lines = [];
  let result;
  fs.rmSync = () => {
    const err = new Error('injected failure');
    err.code = 'EINJECTED';
    throw err;
  };
  try {
    lines = captureConsoleError(() => {
      result = ctx.cleanup();
    });
  } finally {
    fs.rmSync = originalRm;
  }
  assert.equal(result.removed, 0);
  assert.equal(result.failed, 1);
  assert.ok(lines.some((line) => line.indexOf('[test-temp] cleanup failed') !== -1 && line.indexOf('EINJECTED') !== -1));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('can remove a registered directory that is the current working directory', () => {
  const ctx = createRegistry();
  const dir = ctx.makeTempDir('flame-favicon-cwd-');
  const originalCwd = process.cwd();
  process.chdir(dir);
  try {
    assert.equal(ctx.cleanup().removed, 1);
  } finally {
    process.chdir(originalCwd);
  }
  assert.equal(fs.existsSync(dir), false);
});

// ---------------------------------------------------------------------------
// Integration tests: run fixture test files as child processes (directly, so a
// SIGKILL of that process cannot orphan a nested runner child).
// ---------------------------------------------------------------------------

function runFixture(name, options) {
  const opts = options || {};
  const tmpRoot = opts.tmpRoot || makeHarnessDir('it-' + name.replace(/\.js$/, ''));
  const env = Object.assign({}, process.env, { TMPDIR: tmpRoot }, opts.env || {});
  const result = spawnSync(process.execPath, [path.join(FIXTURES, name)], {
    cwd: opts.cwd || REPO_ROOT,
    env,
    encoding: 'utf8',
    timeout: 60000,
  });
  return { result, tmpRoot, leftovers: entries(tmpRoot) };
}

test('integration: normal run cleans up and exits 0', () => {
  const run = runFixture('case-normal.js');
  assert.equal(run.result.status, 0, String(run.result.stderr));
  assert.deepEqual(run.leftovers, []);
});

test('integration: assertion failure still cleans up (exit 1 preserved)', () => {
  const run = runFixture('case-failing.js');
  assert.equal(run.result.status, 1);
  assert.match(String(run.result.stdout) + String(run.result.stderr), /intentional assertion failure/);
  assert.deepEqual(run.leftovers, []);
});

test('integration: thrown exception still cleans up (exit 1 preserved)', () => {
  const run = runFixture('case-throw.js');
  assert.equal(run.result.status, 1);
  assert.match(String(run.result.stdout) + String(run.result.stderr), /intentional throw/);
  assert.deepEqual(run.leftovers, []);
});

test('integration: partial creation before a failure is cleaned up', () => {
  const run = runFixture('case-partial.js');
  assert.equal(run.result.status, 1);
  assert.deepEqual(run.leftovers, []);
});

test('integration: process.exit is covered by the single exit dispatcher', () => {
  const run = runFixture('case-process-exit.js');
  assert.equal(run.result.status, 0, String(run.result.stderr));
  assert.deepEqual(run.leftovers, []);
});

test('integration: relative TMPDIR is resolved once and stays within bounds after chdir', () => {
  const base = makeHarnessDir('relative');
  fs.mkdirSync(path.join(base, 'reltmp'), { recursive: true });
  const run = runFixture('case-relative.js', { tmpRoot: base, cwd: base, env: { TMPDIR: 'reltmp' } });
  assert.equal(run.result.status, 0, String(run.result.stderr));
  assert.deepEqual(entries(path.join(base, 'reltmp')), []);
});

test('integration: concurrent child runs keep independent ownership', async () => {
  const fixture = path.join(FIXTURES, 'case-normal.js');
  const tmpA = makeHarnessDir('concurrent-a');
  const tmpB = makeHarnessDir('concurrent-b');
  function runWithTmp(tmpRoot) {
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [fixture], {
        cwd: REPO_ROOT,
        env: Object.assign({}, process.env, { TMPDIR: tmpRoot }),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      child.stdout.on('data', (data) => { output += String(data); });
      child.stderr.on('data', (data) => { output += String(data); });
      child.on('close', (code) => resolve({ code, output }));
    });
  }
  const [first, second] = await Promise.all([runWithTmp(tmpA), runWithTmp(tmpB)]);
  assert.equal(first.code, 0, first.output);
  assert.equal(second.code, 0, second.output);
  assert.deepEqual(entries(tmpA), []);
  assert.deepEqual(entries(tmpB), []);
});

test('integration: SIGKILL residue is a documented limitation (this test cleans it)', async () => {
  const tmpRoot = makeHarnessDir('sigkill');
  const fixture = path.join(FIXTURES, 'case-sigkill.js');
  const child = spawn(process.execPath, [fixture], {
    cwd: REPO_ROOT,
    env: Object.assign({}, process.env, { TMPDIR: tmpRoot }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const createdDir = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting for fixture dir')), 15000);
    child.stdout.on('data', (data) => {
      output += String(data);
      const match = output.match(/DIR:(.+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1].trim());
      }
    });
    child.stderr.on('data', (data) => { output += String(data); });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
  });
  child.kill('SIGKILL');
  await new Promise((resolve) => child.on('close', resolve));
  assert.equal(fs.existsSync(createdDir), true, 'SIGKILL is expected to leave a residue (documented limitation)');
  rmDir(createdDir);
  assert.deepEqual(entries(tmpRoot), []);
});
