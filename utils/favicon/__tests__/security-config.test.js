'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSecureProductionPassword } = require('../../securityConfig');

test('production rejects missing, empty, known default and placeholder passwords', () => {
  for (const password of [undefined, '', '   ', 'flame_password', 'please-change-me']) {
    assert.throws(
      () => assertSecureProductionPassword({ NODE_ENV: 'production', PASSWORD: password }),
      /Refusing to start/
    );
  }
});

test('production accepts a non-default password', () => {
  assert.doesNotThrow(() =>
    assertSecureProductionPassword({ NODE_ENV: 'production', PASSWORD: 'a-strong-test-password' })
  );
});

test('unset NODE_ENV fails closed, development/test keep convenience', () => {
  assert.throws(
    () => assertSecureProductionPassword({ PASSWORD: 'flame_password' }),
    /Refusing to start/
  );
  assert.doesNotThrow(() => assertSecureProductionPassword({ NODE_ENV: 'development' }));
  assert.doesNotThrow(() => assertSecureProductionPassword({ NODE_ENV: 'test' }));
});
