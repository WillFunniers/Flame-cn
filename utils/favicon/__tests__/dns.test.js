'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveAndPin, createPinnedLookup, withTimeout, createDnsWorkLimiter } = require('../dns');

test('pins IPv4 first and validates all answers', async () => {
  let calls = 0;
  const result = await resolveAndPin('public.example.org', {
    lookup: async (host, opts) => {
      calls += 1;
      assert.equal(host, 'public.example.org');
      assert.equal(opts.all, true);
      assert.equal(opts.verbatim, true);
      return [
        { address: '2001:4860:4860::8888', family: 6 },
        { address: '8.8.8.8', family: 4 },
      ];
    },
    timeoutMs: 200,
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.pinned, { address: '8.8.8.8', family: 4 });
  assert.equal(result.addresses.length, 2);
});

test('rejects a host when any DNS answer is blocked', async () => {
  await assert.rejects(
    resolveAndPin('mixed.example.org', {
      lookup: async () => [
        { address: '8.8.8.8', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ],
      timeoutMs: 200,
    }),
    (err) => err.code === 'BLOCKED_TARGET' && !err.message.includes('127.0.0.1')
  );
});

test('rejects empty/oversized DNS answers', async () => {
  await assert.rejects(
    resolveAndPin('empty.example.org', { lookup: async () => [], timeoutMs: 200 }),
    (err) => err.code === 'UPSTREAM_ERROR'
  );
  const many = Array.from({ length: 33 }, (_, i) => ({
    address: `8.8.${Math.floor(i / 250)}.${(i % 250) + 1}`,
    family: 4,
  }));
  await assert.rejects(
    resolveAndPin('many.example.org', { lookup: async () => many, timeoutMs: 200 }),
    (err) => err.code === 'BLOCKED_TARGET'
  );
});

test('IP literals bypass DNS and are validated directly', async () => {
  let calls = 0;
  const lookup = async () => { calls += 1; return []; };
  const publicResult = await resolveAndPin('8.8.8.8', { lookup });
  assert.equal(calls, 0);
  assert.equal(publicResult.ipLiteral, true);
  assert.equal(publicResult.pinned.address, '8.8.8.8');

  await assert.rejects(
    resolveAndPin('10.0.0.1', { lookup }),
    (err) => err.code === 'BLOCKED_TARGET'
  );
  assert.equal(calls, 0);
});

test('DNS timeout is bounded', async () => {
  const never = new Promise(() => {});
  await assert.rejects(
    resolveAndPin('slow.example.org', { lookup: () => never, timeoutMs: 50 }),
    (err) => err.code === 'TIMEOUT'
  );
});

test('pinned lookup supports both all=true and three-argument forms', async () => {
  const pin = { address: '8.8.8.8', family: 4 };
  const lookup = createPinnedLookup('public.example.org', pin);

  const all = await new Promise((resolve, reject) => {
    lookup('public.example.org', { all: true }, (err, addresses) => {
      if (err) reject(err); else resolve(addresses);
    });
  });
  assert.deepEqual(all, [pin]);

  const single = await new Promise((resolve, reject) => {
    lookup('public.example.org', {}, (err, address, family) => {
      if (err) reject(err); else resolve({ address, family });
    });
  });
  assert.deepEqual(single, pin);

  await new Promise((resolve) => {
    lookup('other.example.org', {}, (err) => {
      assert.equal(err.code, 'EHOSTMISMATCH');
      resolve();
    });
  });
});

test('withTimeout rejects bounded', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 20), (err) => err.code === 'TIMEOUT');
});


test('accepts 9/18/64 raw and 32 unique addresses; rejects 65 raw or 33 unique', async () => {
  const nine = await resolveAndPin('nine.example.org', {
    lookup: async () => Array.from({ length: 9 }, (_, i) => ({ address: `8.8.8.${i + 1}`, family: 4 })),
    timeoutMs: 200,
  });
  assert.equal(nine.addresses.length, 9);

  const eighteen = await resolveAndPin('bili.example.org', {
    lookup: async () => Array.from({ length: 18 }, (_, i) => ({
      address: i < 10 ? `14.17.92.${i + 1}` : `240e:97c:20:d00::${i}`,
      family: i < 10 ? 4 : 6,
    })),
    timeoutMs: 200,
  });
  assert.equal(eighteen.addresses.length, 18);
  assert.equal(eighteen.pinned.family, 4);

  const sixtyFourRaw = await resolveAndPin('raw64.example.org', {
    lookup: async () => Array.from({ length: 64 }, () => ({ address: '8.8.8.8', family: 4 })),
    timeoutMs: 200,
  });
  assert.equal(sixtyFourRaw.addresses.length, 1); // dedupe after validation
  await assert.rejects(
    resolveAndPin('raw65.example.org', {
      lookup: async () => Array.from({ length: 65 }, () => ({ address: '8.8.8.8', family: 4 })),
      timeoutMs: 200,
    }),
    (err) => err.code === 'BLOCKED_TARGET'
  );

  const thirtyTwo = await resolveAndPin('unique32.example.org', {
    lookup: async () => Array.from({ length: 32 }, (_, i) => ({
      address: `8.8.${Math.floor(i / 250)}.${(i % 250) + 1}`,
      family: 4,
    })),
    timeoutMs: 200,
  });
  assert.equal(thirtyTwo.addresses.length, 32);
  await assert.rejects(
    resolveAndPin('unique33.example.org', {
      lookup: async () => Array.from({ length: 33 }, (_, i) => ({
        address: `8.8.${Math.floor(i / 250)}.${(i % 250) + 1}`,
        family: 4,
      })),
      timeoutMs: 200,
    }),
    (err) => err.code === 'BLOCKED_TARGET'
  );
});

test('derives family from net.isIP and rejects whitespace addresses', async () => {
  const spoofed = await resolveAndPin('family.example.org', {
    lookup: async () => [{ address: '8.8.8.8', family: 6 }],
    timeoutMs: 200,
  });
  assert.deepEqual(spoofed.pinned, { address: '8.8.8.8', family: 4 });

  await assert.rejects(
    resolveAndPin('space.example.org', {
      lookup: async () => [{ address: ' 8.8.8.8 ', family: 4 }],
      timeoutMs: 200,
    }),
    (err) => err.code === 'UPSTREAM_ERROR'
  );
});

test('DNS in-flight slot is held until the underlying lookup settles', async () => {
  const limiter = createDnsWorkLimiter(1);
  let settle;
  const lookup = () => new Promise((resolve) => { settle = resolve; });
  const pending = resolveAndPin('slow.example.org', {
    lookup,
    timeoutMs: 20,
    dnsLimiter: limiter,
  });
  await assert.rejects(pending, (err) => err.code === 'TIMEOUT');
  assert.equal(limiter.active, 1);
  assert.equal(limiter.stats.timedOut, 1);

  settle([{ address: '8.8.8.8', family: 4 }]);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(limiter.active, 0);
  assert.equal(limiter.stats.completed, 1);
});

test('DNS in-flight cap rejects new work and recovers after settle', async () => {
  const limiter = createDnsWorkLimiter(1);
  let settle;
  const first = resolveAndPin('one.example.org', {
    lookup: () => new Promise((resolve) => { settle = resolve; }),
    timeoutMs: 200,
    dnsLimiter: limiter,
  });
  await assert.rejects(
    resolveAndPin('two.example.org', {
      lookup: async () => [{ address: '8.8.8.8', family: 4 }],
      timeoutMs: 200,
      dnsLimiter: limiter,
    }),
    (err) => err.code === 'SERVER_BUSY'
  );
  settle([{ address: '8.8.8.8', family: 4 }]);
  await first;
  assert.equal(limiter.active, 0);
  const next = await resolveAndPin('three.example.org', {
    lookup: async () => [{ address: '8.8.8.8', family: 4 }],
    timeoutMs: 200,
    dnsLimiter: limiter,
  });
  assert.equal(next.pinned.address, '8.8.8.8');
});

test('aborting the wait keeps the DNS slot until settle', async () => {
  const limiter = createDnsWorkLimiter(1);
  let settle;
  const controller = new AbortController();
  const pending = resolveAndPin('abort.example.org', {
    lookup: () => new Promise((resolve) => { settle = resolve; }),
    timeoutMs: 200,
    dnsLimiter: limiter,
    signal: controller.signal,
  });
  controller.abort();
  await assert.rejects(pending, (err) => err.code === 'UPSTREAM_ERROR');
  assert.equal(limiter.active, 1);
  settle([{ address: '8.8.8.8', family: 4 }]);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(limiter.active, 0);
});

test('canonicalizes IPv6 textual variants for unique counting', async () => {
  const forms = [];
  for (let i = 0; i < 33; i += 1) {
    const pad = (n) => n.toString(16).padStart(4, '0');
    forms.push({ address: `2001:4860:4860:${pad(i)}:${pad(i)}:${pad(i)}:${pad(i)}:${pad(i)}`, family: 6 });
  }
  // All 33 are distinct addresses; ensure cap still applies.
  await assert.rejects(
    resolveAndPin('many-v6.example.org', { lookup: async () => forms, timeoutMs: 200 }),
    (err) => err.code === 'BLOCKED_TARGET'
  );

  // Same IPv6 zero-padding/case forms collapse to one unique address.
  const same = Array.from({ length: 33 }, (_, i) => ({
    address: i % 2 === 0 ? '2001:4860:4860:0000:0000:0000:0000:8888' : '2001:4860:4860:0:0:0:0:8888',
    family: 6,
  }));
  const result = await resolveAndPin('same-v6.example.org', { lookup: async () => same, timeoutMs: 200 });
  assert.equal(result.addresses.length, 1);
  assert.equal(result.pinned.family, 6);
});

test('IPv4-mapped addresses are pinned as IPv4 and deduped with plain IPv4', async () => {
  const result = await resolveAndPin('mapped.example.org', {
    lookup: async () => [
      { address: '::ffff:8.8.8.8', family: 6 },
      { address: '8.8.8.8', family: 4 },
    ],
    timeoutMs: 200,
  });
  assert.equal(result.addresses.length, 1);
  assert.deepEqual(result.pinned, { address: '8.8.8.8', family: 4 });
});
