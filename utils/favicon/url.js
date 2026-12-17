'use strict';

const net = require('node:net');
const { CODES, FaviconError } = require('./errors');
const { stripBrackets } = require('./ip');

const DEFAULT_PORTS = Object.freeze({ 'http:': 80, 'https:': 443 });
const BLOCKED_HOST_SUFFIXES = Object.freeze([
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.lan',
  '.test',
  '.invalid',
  '.example',
  '.onion',
  '.arpa',
]);
const BLOCKED_HOSTS = Object.freeze(['localhost', 'localhost.localdomain', 'metadata', 'instance-data']);

const CONTROL_OR_SPACE = /[\u0000-\u0020\u007f]/;

function reject(message, code = CODES.INVALID_URL) {
  throw new FaviconError(code, message);
}

function validateHostname(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) reject('URL host is required');
  if (host.length > 253) reject('URL host is too long');
  if (host.endsWith('.')) reject('Trailing-dot hosts are not allowed');
  if (host.includes('%')) reject('Encoded host characters are not allowed');
  if (CONTROL_OR_SPACE.test(host)) reject('Invalid host characters');

  if (net.isIP(host)) return host;

  if (host.startsWith('[') || host.endsWith(']')) {
    // A bracket form should already have been handled by URL; reject if not.
    reject('Invalid IPv6 host');
  }

  if (host.includes(':')) reject('Invalid host');
  if (BLOCKED_HOSTS.includes(host)) reject('Host is not allowed');
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix))) {
    reject('Host is not allowed');
  }

  if (!host.includes('.')) reject('Single-label hosts are not allowed');

  const labels = host.split('.');
  for (const label of labels) {
    if (!label || label.length > 63) reject('Invalid host label');
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)) reject('Invalid host label');
  }

  return host;
}

/**
 * Normalize and validate a user-supplied target.
 *
 * - scheme-less input is treated as http:// (same as the existing UI link)
 * - query and fragment are dropped before any network request
 * - only http:80 and https:443 are allowed
 * - userinfo, empty host, single-label/blocked hosts and IP literals are
 *   validated here; IP address policy is applied by the caller/DNS layer too.
 *
 * @param {string} input
 * @param {{allowedPorts?: number[]}} [options] test-only override
 * @returns {{urlObject: URL, href: string, protocol: string, hostname: string,
 *   host: string, port: number, pathname: string, origin: string,
 *   isIpLiteral: boolean, ip: string|null}}
 */
function normalizeTarget(input, options = {}) {
  if (typeof input !== 'string') reject('URL must be a string');
  const raw = input.trim();
  if (!raw) reject('URL is required');
  if (Buffer.byteLength(raw, 'utf8') > 2048) reject('URL is too long');
  if (CONTROL_OR_SPACE.test(raw)) reject('URL contains whitespace or control characters');

  let candidate = raw;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    candidate = candidate.startsWith('//') ? `http:${candidate}` : `http://${candidate}`;
  }

  // Reject an authority userinfo marker before WHATWG normalization can
  // discard an empty `@` (e.g. http://@example.com/).
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*@/i.test(candidate)) {
    reject('URL userinfo is not allowed');
  }

  let url;
  try {
    url = new URL(candidate);
  } catch (err) {
    reject('URL could not be parsed');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new FaviconError(CODES.UNSUPPORTED_SCHEME, 'Only http and https are supported');
  }
  // Reject userinfo, including an empty `@` authority form. Do not test the
  // whole href for '@': a path such as /@user is valid.
  if (url.username || url.password || /^[a-z]+:\/\/[^/]*@/i.test(url.href)) {
    reject('URL userinfo is not allowed');
  }

  const hostname = validateHostname(stripBrackets(url.hostname));
  const defaultPort = DEFAULT_PORTS[url.protocol];
  let port = url.port ? Number(url.port) : defaultPort;
  if (!Number.isInteger(port) || port < 1 || port > 65535) reject('Invalid port');

  // Production default is scheme-specific: http:80 / https:443.
  // Tests may pass an explicit allowlist for a local mock server.
  const allowedPorts = Array.isArray(options.allowedPorts)
    ? options.allowedPorts
    : [defaultPort];
  if (!allowedPorts.includes(port)) reject('Only ports 80 and 443 are allowed');

  // Drop fragment and query before any DNS or network work.
  url.hash = '';
  url.search = '';

  const isIpLiteral = net.isIP(hostname) !== 0;
  const ip = isIpLiteral ? stripBrackets(hostname) : null;

  return {
    urlObject: url,
    href: url.href,
    protocol: url.protocol,
    hostname,
    host: url.host,
    port,
    pathname: url.pathname || '/',
    origin: url.origin,
    isIpLiteral,
    ip,
  };
}

module.exports = {
  DEFAULT_PORTS,
  BLOCKED_HOST_SUFFIXES,
  validateHostname,
  normalizeTarget,
};
