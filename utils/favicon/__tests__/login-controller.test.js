'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const login = require('../../../controllers/auth/login');

function invoke(body) {
  return new Promise((resolve) => {
    const req = { body };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(data) { resolve({ status: this.statusCode, data }); },
    };
    const next = (err) => resolve({ status: err.statusCode || 500, error: err });
    login(req, res, next).then(() => resolve({ status: 500, error: new Error('unexpected') }));
  });
}

test('login rejects non-string/empty passwords and malformed duration', async () => {
  const previousPassword = process.env.PASSWORD;
  const previousSecret = process.env.SECRET;
  process.env.PASSWORD = 'a-strong-test-password';
  process.env.SECRET = 'login-test-secret';
  try {
    assert.equal((await invoke({ password: [], duration: '1d' })).status, 401);
    assert.equal((await invoke({ password: '', duration: '1d' })).status, 401);
    assert.equal((await invoke({ password: 'a-strong-test-password', duration: 'forever' })).status, 400);
    const ok = await invoke({ password: 'a-strong-test-password', duration: '1d' });
    assert.equal(ok.status, 200);
    assert.equal(typeof ok.data.data.token, 'string');
  } finally {
    process.env.PASSWORD = previousPassword;
    process.env.SECRET = previousSecret;
  }
});
