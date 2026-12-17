'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Deadline } = require('../deadline');

test('deadline exposes a bounded remaining time and slice', () => {
  const deadline = new Deadline(1000);
  assert.ok(deadline.remaining() > 0 && deadline.remaining() <= 1000);
  assert.equal(deadline.expired(), false);
  assert.ok(deadline.slice(5000) <= 1000);
  assert.ok(deadline.slice(1) >= 1);
});

test('expired deadline asserts with TIMEOUT', async () => {
  const deadline = new Deadline(10);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(deadline.expired(), true);
  assert.throws(() => deadline.assert(), (err) => err.code === 'TIMEOUT');
});
