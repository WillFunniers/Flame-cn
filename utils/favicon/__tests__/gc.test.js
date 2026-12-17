'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { put } = require('../cache');
const { cleanupFromBookmarks, collectReferencedIcons } = require('../gc');
const fixtures = require('./fixtures');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);

async function oldFile(dir, icon) {
  const file = path.join(dir, icon.slice('favicons/'.length));
  const date = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  await fs.utimes(file, date, date);
}

test('collectReferencedIcons uses attributes icon', async () => {
  let options;
  const model = {
    findAll: async (opts) => {
      options = opts;
      return [{ icon: 'favicons/abc.png' }, { icon: 'manual.png' }];
    },
  };
  const refs = await collectReferencedIcons(model);
  assert.deepEqual(options, { attributes: ['icon'] });
  assert.deepEqual(refs, ['favicons/abc.png', 'manual.png']);
});

test('cleanupFromBookmarks passes references and defaults to dry-run', async () => {
  const dir = await temp.makeTempDirAsync('flame-favicon-gc-');
  const keep = await put(fixtures.PNG_1X1, { dir });
  const remove = await put(fixtures.ICO_1X1, { dir });
  await oldFile(dir, keep.icon);
  await oldFile(dir, remove.icon);

  const model = { findAll: async () => [{ icon: keep.icon }] };
  const result = await cleanupFromBookmarks({ dir, model, now: Date.now() });
  assert.equal(result.dryRun, true);
  assert.equal(result.wouldDelete.some((f) => f.name === `${remove.hash}.ico`), true);
  assert.equal(result.wouldDelete.some((f) => f.name === `${keep.hash}.png`), false);
  assert.equal((await fs.readdir(dir)).includes(`${remove.hash}.ico`), true);
});

test('cleanupFromBookmarks can delete when explicitly requested', async () => {
  const dir = await temp.makeTempDirAsync('flame-favicon-gc-');
  const keep = await put(fixtures.PNG_1X1, { dir });
  const remove = await put(fixtures.ICO_1X1, { dir });
  await oldFile(dir, keep.icon);
  await oldFile(dir, remove.icon);
  const result = await cleanupFromBookmarks({
    dir,
    model: { findAll: async () => [{ icon: keep.icon }] },
    dryRun: false,
    now: Date.now(),
  });
  assert.deepEqual(result.deleted, [`${remove.hash}.ico`]);
  assert.equal((await fs.readdir(dir)).includes(`${keep.hash}.png`), true);
});
