'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { refreshBookmarkFavicon } = require('../refresh-service');

function makeModel(initial) {
  let current = initial;
  const calls = [];
  return {
    calls,
    async findByPk(id) { return current ? { ...current } : null; },
    async update(values, options) {
      calls.push({ values, options });
      if (options.where.icon !== current.icon || options.where.url !== current.url) return [0];
      current = { ...current, icon: values.icon };
      return [1];
    },
  };
}
const newIcon = `favicons/${'c'.repeat(64)}.png`;
const result = { icon: newIcon, format: 'png', bytes: 1, width: 1, height: 1, cached: false };

test('missing bookmark is BOOKMARK_NOT_FOUND and does not discover', async () => {
  let called = false;
  const model = makeModel(null);
  await assert.rejects(
    refreshBookmarkFavicon({ bookmarkId: 1, Bookmark: model, discover: async () => { called = true; } }),
    (err) => err.code === 'BOOKMARK_NOT_FOUND'
  );
  assert.equal(called, false);
});

test('manual icon is 409 and force is required before discovery', async () => {
  let called = false;
  const model = makeModel({ id: 1, url: 'https://www.example.org/', icon: 'book-open-outline' });
  await assert.rejects(
    refreshBookmarkFavicon({ bookmarkId: 1, Bookmark: model, discover: async () => { called = true; } }),
    (err) => err.code === 'ICON_MANUAL_PROTECTED' && err.details.requiresForce === true
  );
  assert.equal(called, false);
});

test('force bypasses only manual protection and uses the stored URL', async () => {
  let usedUrl = null;
  const model = makeModel({ id: 1, url: 'https://www.example.org/', icon: 'book-open-outline' });
  const out = await refreshBookmarkFavicon({
    bookmarkId: 1,
    force: true,
    Bookmark: model,
    discover: async (url) => { usedUrl = url; return result; },
  });
  assert.equal(usedUrl, 'https://www.example.org/');
  assert.equal(out.meta.previousIcon, 'book-open-outline');
  assert.equal(out.meta.changed, true);
  assert.equal(out.bookmark.icon, newIcon);
});

test('discovery failure does not update the DB or clear the icon', async () => {
  const model = makeModel({ id: 1, url: 'https://www.example.org/', icon: `favicons/${'d'.repeat(64)}.ico` });
  await assert.rejects(
    refreshBookmarkFavicon({
      bookmarkId: 1,
      Bookmark: model,
      discover: async () => { throw new Error('boom'); },
    }),
    /boom/
  );
  assert.equal(model.calls.length, 0);
});

test('unchanged icon returns changed=false without a DB update', async () => {
  const icon = `favicons/${'e'.repeat(64)}.ico`;
  const model = makeModel({ id: 1, url: 'https://www.example.org/', icon });
  const out = await refreshBookmarkFavicon({
    bookmarkId: 1,
    Bookmark: model,
    discover: async () => ({ ...result, icon, format: 'ico' }),
  });
  assert.equal(out.meta.changed, false);
  assert.equal(model.calls.length, 0);
});

test('conditional update conflict is BOOKMARK_CHANGED and does not overwrite', async () => {
  const model = makeModel({ id: 1, url: 'https://www.example.org/', icon: '' });
  // Simulate a concurrent change after discovery by changing the current row
  // through a custom model update that always returns 0.
  model.update = async () => [0];
  await assert.rejects(
    refreshBookmarkFavicon({ bookmarkId: 1, Bookmark: model, discover: async () => result }),
    (err) => err.code === 'BOOKMARK_CHANGED'
  );
});
