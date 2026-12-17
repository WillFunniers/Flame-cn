'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { abortOnResponseClose } = require('../request-abort');

test('aborts only when the response closes before finishing', () => {
  const res = new EventEmitter();
  res.writableEnded = false;
  const controller = new AbortController();
  const remove = abortOnResponseClose(res, controller);
  assert.equal(controller.signal.aborted, false);
  res.emit('close');
  assert.equal(controller.signal.aborted, true);
  remove();

  const finished = new EventEmitter();
  finished.writableEnded = true;
  const controller2 = new AbortController();
  const remove2 = abortOnResponseClose(finished, controller2);
  finished.emit('close');
  assert.equal(controller2.signal.aborted, false);
  remove2();
});
