'use strict';

const DEFAULT_PASSWORDS = new Set(['flame_password', 'please-change-me']);

/**
 * Production must not start with an absent or publicly known password.
 * Development/test keep their local convenience behavior.
 */
function assertSecureProductionPassword(env = process.env) {
  const mode = String(env.NODE_ENV || 'production');
  if (mode === 'development' || mode === 'test') return;

  const password = String(env.PASSWORD || '').trim();
  if (!password || DEFAULT_PASSWORDS.has(password)) {
    throw new Error(
      'Refusing to start: set a non-default PASSWORD (FLAME_PASSWORD) for production'
    );
  }
}

module.exports = {
  DEFAULT_PASSWORDS,
  assertSecureProductionPassword,
};
