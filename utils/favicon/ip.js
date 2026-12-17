'use strict';

const net = require('node:net');
const { CODES, FaviconError } = require('./errors');

/** IPv4 ranges that must never be contacted by the favicon resolver. */
const BLOCKED_V4 = Object.freeze([
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24], // 6to4 relay anycast
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, includes 255.255.255.255
]);

function stripBrackets(value) {
  if (typeof value !== 'string') return '';
  if (value.startsWith('[') && value.endsWith(']')) {
    return value.slice(1, -1);
  }
  return value;
}

function ipv4ToInt(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return null;
  }
  return (
    (((parts[0] << 24) >>> 0) +
      ((parts[1] << 16) >>> 0) +
      ((parts[2] << 8) >>> 0) +
      parts[3]) >>>
    0
  );
}

function inV4Range(address, base, bits) {
  const ip = ipv4ToInt(address);
  const netInt = ipv4ToInt(base);
  if (ip === null || netInt === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ip & mask) === (netInt & mask);
}

/**
 * Parse an IPv6 address into eight 16-bit groups.
 * Returns null for anything not accepted by net.isIPv6.
 */
function parseIPv6(address) {
  const raw = stripBrackets(address);
  if (!raw || raw.includes('%') || !net.isIPv6(raw)) return null;

  let value = raw.toLowerCase();

  // Normalize an embedded IPv4 suffix (e.g. ::ffff:192.168.1.1).
  if (value.includes('.')) {
    const lastColon = value.lastIndexOf(':');
    if (lastColon === -1) return null;
    const v4 = value.slice(lastColon + 1);
    if (!net.isIPv4(v4)) return null;
    const parts = v4.split('.').map(Number);
    const hi = ((parts[0] << 8) | parts[1]).toString(16);
    const lo = ((parts[2] << 8) | parts[3]).toString(16);
    value = `${value.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = value.split('::');
  if (halves.length > 2) return null;

  const parseHalf = (half) => {
    if (half === '') return [];
    return half.split(':').map((group) => {
      if (!/^[0-9a-f]{1,4}$/.test(group)) return NaN;
      return parseInt(group, 16);
    });
  };

  const left = parseHalf(halves[0]);
  const right = halves.length === 2 ? parseHalf(halves[1]) : [];
  if ([...left, ...right].some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) {
    return null;
  }

  if (halves.length === 1) {
    if (left.length !== 8) return null;
    return left;
  }

  const zeros = 8 - left.length - right.length;
  if (zeros < 1) return null;
  const groups = [...left, ...new Array(zeros).fill(0), ...right];
  return groups.length === 8 ? groups : null;
}

function groupsToBytes(groups) {
  const out = Buffer.alloc(16);
  groups.forEach((group, i) => out.writeUInt16BE(group, i * 2));
  return out;
}

function v4FromBytes(bytes, offset) {
  return `${bytes[offset]}.${bytes[offset + 1]}.${bytes[offset + 2]}.${bytes[offset + 3]}`;
}

/**
 * Classify IPv6.
 * Only 2000::/3 global unicast is allowed, after subtracting the special
 * ranges that can embed IPv4 or otherwise bypass the intent of the policy.
 */
function isPublicIPv6(groups) {
  if (!Array.isArray(groups) || groups.length !== 8) return false;

  const first = groups[0];

  // ::ffff:0:0/96 — IPv4-mapped. Decode and apply IPv4 rules.
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const bytes = groupsToBytes(groups);
    const v4 = v4FromBytes(bytes, 12);
    return isPublicIPv4(v4);
  }

  // ::/96 (IPv4-compatible) is ambiguous/deprecated; reject all.
  if (groups.slice(0, 6).every((g) => g === 0)) return false;

  // Only 2000::/3 is globally routable unicast.
  if ((first & 0xe000) !== 0x2000) return false;

  // 2001::/23 — Teredo, ORCHID, benchmarking, etc.
  if (first === 0x2001 && (groups[1] & 0xfe00) === 0) return false;

  // 2001:db8::/32 — documentation.
  if (first === 0x2001 && groups[1] === 0x0db8) return false;

  // 2002::/16 — 6to4 (embeds IPv4).
  if (first === 0x2002) return false;

  // 3ffe::/16 — old 6bone.
  if (first === 0x3ffe) return false;

  // Redundant defensive checks; these are outside 2000::/3 already.
  if (first >= 0xfc00 && first <= 0xfdff) return false; // ULA
  if (first >= 0xfe80 && first <= 0xfebf) return false; // link-local
  if (first >= 0xfec0 && first <= 0xfeff) return false; // site-local
  if (first >= 0xff00) return false; // multicast

  return true;
}

function isPublicIPv4(address) {
  if (!net.isIPv4(address)) return false;
  for (const [base, bits] of BLOCKED_V4) {
    if (inV4Range(address, base, bits)) return false;
  }
  return true;
}

/**
 * @returns {{allowed:boolean, family:4|6|0, address:string, reason:string}}
 */
function classifyAddress(address) {
  const value = stripBrackets(String(address || '')).trim();
  if (!value) return { allowed: false, family: 0, address: value, reason: 'empty' };

  if (net.isIPv4(value)) {
    return {
      allowed: isPublicIPv4(value),
      family: 4,
      address: value,
      reason: isPublicIPv4(value) ? 'public-v4' : 'blocked-v4',
    };
  }

  if (net.isIPv6(value)) {
    const groups = parseIPv6(value);
    if (!groups) return { allowed: false, family: 6, address: value, reason: 'bad-ipv6' };
    const allowed = isPublicIPv6(groups);
    return {
      allowed,
      family: 6,
      address: value,
      reason: allowed ? 'public-v6' : 'blocked-v6',
    };
  }

  return { allowed: false, family: 0, address: value, reason: 'not-an-ip' };
}

function isPublicIp(address) {
  return classifyAddress(address).allowed;
}

function assertPublicAddress(address) {
  const result = classifyAddress(address);
  if (!result.allowed) {
    // Never include the address in the error message: it may be an internal
    // target and would leak through logs/error responses.
    throw new FaviconError(CODES.BLOCKED_TARGET, 'Target address is not allowed');
  }
  return result;
}

/**
 * Stable key for rate limiting. IPv6 is aggregated to /64 so an attacker
 * cannot rotate through a /64 to bypass a per-address bucket.
 */
function addressKey(address) {
  const value = stripBrackets(String(address || ''));
  if (net.isIPv4(value)) return value;
  const groups = parseIPv6(value);
  if (!groups) return 'unknown';
  // IPv4-mapped clients on a dual-stack listener arrive as ::ffff:a.b.c.d.
  // Key them by the embedded IPv4 address, not by the all-zero /64 prefix.
  if (groups[0] === 0 && groups[1] === 0 && groups[2] === 0 &&
      groups[3] === 0 && groups[4] === 0 && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
  }
  return groups
    .slice(0, 4)
    .map((g) => g.toString(16).padStart(4, '0'))
    .join(':');
}

module.exports = {
  BLOCKED_V4,
  stripBrackets,
  parseIPv6,
  classifyAddress,
  isPublicIPv4,
  isPublicIPv6,
  isPublicIp,
  assertPublicAddress,
  addressKey,
};
