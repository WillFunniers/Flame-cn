'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTarget } = require('../url');

const codeOf = (fn) => {
  try { fn(); } catch (err) { return err.code; }
  return 'NO_ERROR';
};

test('accepts normal http/https and drops query/fragment', () => {
  const a = normalizeTarget('https://www.example.com/path?token=secret#frag');
  assert.equal(a.href, 'https://www.example.com/path');
  assert.equal(a.protocol, 'https:');
  assert.equal(a.port, 443);
  assert.equal(a.pathname, '/path');
  assert.equal(a.isIpLiteral, false);

  const b = normalizeTarget('example.com');
  assert.equal(b.href, 'http://example.com/');
  assert.equal(b.port, 80);
});

test('accepts only 80/443 and matching scheme', () => {
  assert.equal(normalizeTarget('http://example.com:80/').port, 80);
  assert.equal(normalizeTarget('https://example.com:443/').port, 443);
  assert.equal(codeOf(() => normalizeTarget('http://example.com:8080/')), 'INVALID_URL');
  assert.equal(codeOf(() => normalizeTarget('https://example.com:8443/')), 'INVALID_URL');
  assert.equal(codeOf(() => normalizeTarget('http://example.com:443/')), 'INVALID_URL');
  assert.equal(codeOf(() => normalizeTarget('https://example.com:80/')), 'INVALID_URL');
  assert.equal(codeOf(() => normalizeTarget('http://example.com:0/')), 'INVALID_URL');
});

test('rejects userinfo, empty host, whitespace, overlong and unsupported schemes', () => {
  for (const value of [
    'http://user:pass@example.com/',
    'http://user@example.com/',
    'http://@example.com/',
    'http://',
    'http:///path',
    'ftp://example.com/',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'http://exa mple.com/',
    `https://example.com/${'a'.repeat(2050)}`,
  ]) {
    assert.notEqual(codeOf(() => normalizeTarget(value)), 'NO_ERROR', value);
  }
});

test('rejects blocked hostnames and suffixes', () => {
  for (const host of [
    'localhost',
    'localhost.',
    'intranet',
    'redis',
    'foo.local',
    'foo.localhost',
    'foo.internal',
    'foo.home.arpa',
    'foo.test',
    'foo.invalid',
    'foo.example',
    'foo.onion',
  ]) {
    assert.equal(codeOf(() => normalizeTarget(`http://${host}/`)), 'INVALID_URL', host);
  }
});

test('handles IPv6 bracket forms and normalizes IPv4 literals', () => {
  const v6 = normalizeTarget('http://[::1]/');
  assert.equal(v6.hostname, '::1');
  assert.equal(v6.isIpLiteral, true);
  assert.equal(v6.ip, '::1');
  assert.equal(v6.href, 'http://[::1]/');

  const mapped = normalizeTarget('http://[::ffff:127.0.0.1]/');
  assert.equal(mapped.isIpLiteral, true);
  assert.match(mapped.hostname, /^::ffff:/);

  const decimal = normalizeTarget('https://2130706433/');
  assert.equal(decimal.hostname, '127.0.0.1');
  assert.equal(decimal.isIpLiteral, true);
});

test('allows @ in path but rejects authority userinfo', () => {
  assert.equal(normalizeTarget('http://example.com/@user').href, 'http://example.com/@user');
  assert.equal(codeOf(() => normalizeTarget('http://user:@example.com/')), 'INVALID_URL');
});

test('test-only allowedPorts override does not change defaults', () => {
  assert.equal(codeOf(() => normalizeTarget('http://127.0.0.1:12345/')), 'INVALID_URL');
  const testTarget = normalizeTarget('http://127.0.0.1:12345/', { allowedPorts: [12345] });
  assert.equal(testTarget.port, 12345);
  assert.equal(testTarget.isIpLiteral, true);
});
