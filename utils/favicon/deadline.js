'use strict';

const { CODES, FaviconError } = require('./errors');

class Deadline {
  constructor(ms = 10000) {
    const value = Number(ms);
    this.totalMs = Number.isFinite(value) && value > 0 ? value : 10000;
    this.endsAt = Date.now() + this.totalMs;
  }

  remaining() {
    return Math.max(0, this.endsAt - Date.now());
  }

  expired() {
    return this.remaining() <= 0;
  }

  assert() {
    if (this.expired()) {
      throw new FaviconError(CODES.TIMEOUT, 'Favicon request timed out');
    }
  }

  /** A per-operation timeout that never exceeds the overall deadline. */
  slice(ms) {
    return Math.max(1, Math.min(Number(ms) || 0, this.remaining() || 1));
  }
}

module.exports = { Deadline };
