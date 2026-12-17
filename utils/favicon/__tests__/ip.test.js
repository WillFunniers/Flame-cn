'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyAddress,
  isPublicIp,
  parseIPv6,
  addressKey,
  assertPublicAddress,
} = require('../ip');

test('allows public IPv4', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34']) {
    assert.equal(isPublicIp(ip), true, ip);
  }
});

test('blocks RFC1918, loopback, link-local, CGNAT and special IPv4', () => {
  const blocked = [
    '0.0.0.0',
    '0.1.2.3',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '127.255.255.255',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.1',
    '192.0.2.1',
    '192.88.99.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '240.0.0.1',
    '255.255.255.255',
  ];
  for (const ip of blocked) {
    assert.equal(isPublicIp(ip), false, ip);
  }
});

test('allows public 2000::/3 IPv6 and blocks special IPv6', () => {
  const allowed = [
    '2001:4860:4860::8888',
    '2606:4700:4700::1111',
    '2a00:1450:4001:81b::200e',
  ];
  const blocked = [
    '::',
    '::1',
    'fe80::1',
    'fc00::1',
    'fd00::1',
    'fec0::1',
    'ff02::1',
    '2001:db8::1',
    '2001:0:4136:e378::1', // Teredo
    '2001:2::1', // benchmarking
    '2001:10::1', // ORCHID
    '2001:20::1', // ORCHIDv2
    '2002:7f00:1::', // 6to4
    '3ffe::1',
    '100::1',
    '64:ff9b::7f00:1', // NAT64
    '64:ff9b:1::7f00:1',
    '::10.0.0.1', // IPv4-compatible
  ];
  for (const ip of allowed) assert.equal(isPublicIp(ip), true, ip);
  for (const ip of blocked) assert.equal(isPublicIp(ip), false, ip);
});

test('IPv4-mapped IPv6 is decoded and classified as IPv4', () => {
  assert.equal(isPublicIp('::ffff:8.8.8.8'), true);
  assert.equal(isPublicIp('::ffff:127.0.0.1'), false);
  assert.equal(isPublicIp('::ffff:10.0.0.1'), false);
  assert.equal(isPublicIp('::ffff:7f00:1'), false);
});

test('parseIPv6 handles compressed and embedded forms', () => {
  assert.deepEqual(parseIPv6('::1'), [0, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(parseIPv6('2001:db8::1'), [0x2001, 0x0db8, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(parseIPv6('::ffff:127.0.0.1'), [0, 0, 0, 0, 0, 0xffff, 0x7f00, 0x0001]);
  assert.equal(parseIPv6('not-an-ip'), null);
});

test('addressKey aggregates IPv6 to /64 and keeps IPv4', () => {
  assert.equal(addressKey('127.0.0.1'), '127.0.0.1');
  assert.equal(addressKey('2001:4860:4860:1234::1'), '2001:4860:4860:1234');
  assert.equal(addressKey('2001:4860:4860:1234::2'), '2001:4860:4860:1234');
  assert.notEqual(addressKey('2001:4860:4860:1234::1'), addressKey('2001:4860:4860:5678::1'));
});

test('assertPublicAddress throws a generic error without the address', () => {
  assert.throws(
    () => assertPublicAddress('10.0.0.1'),
    (err) => err.code === 'BLOCKED_TARGET' && !err.message.includes('10.0.0.1')
  );
  const result = assertPublicAddress('8.8.8.8');
  assert.equal(classifyAddress(result.address).allowed, true);
});
