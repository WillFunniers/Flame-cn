'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { discoverFavicon } = require('../discovery');
const { createHttpClient } = require('../http');
const { assertPublicAddress } = require('../ip');
const fixtures = require('./fixtures');
const { createTempContext } = require('../../__tests__/support/temp-dir');

const temp = createTempContext(test);

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}
function close(server) {
  return new Promise((resolve) => server.close(resolve));
}
function allowLoopbackOnly(address) {
  if (address === '127.0.0.1') return { allowed: true, family: 4, address };
  return assertPublicAddress(address);
}
function clientFor(port) {
  return createHttpClient({
    testMode: true,
    allowedPorts: [port],
    assertAddress: allowLoopbackOnly,
    lookup: async () => [{ address: '127.0.0.1', family: 4 }],
  });
}
async function cacheDir() {
  return temp.makeTempDirAsync('flame-favicon-discovery-');
}

function handler(req, res, state) {
  state.hits[req.url] = (state.hits[req.url] || 0) + 1;
  if (req.url === '/page-html') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><head><link rel="icon" href="/icon.png"></head></html>');
    return;
  }
  if (req.url === '/page-manifest') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>');
    return;
  }
  if (req.url === '/page-root') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><head></head></html>');
    return;
  }
  if (req.url === '/page-svg') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><head><link rel="icon" href="/icon.svg" type="image/svg+xml"></head></html>');
    return;
  }
  if (req.url === '/page-private-icon') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<html><head><link rel="icon" href="http://10.0.0.1:${state.port}/secret.png"></head></html>`);
    return;
  }
  if (req.url === '/page-private-manifest') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<html><head><link rel="manifest" href="http://10.0.0.1:${state.port}/manifest.json"></head></html>`);
    return;
  }
  if (req.url === '/manifest.json') {
    res.writeHead(200, { 'Content-Type': 'application/manifest+json' });
    res.end(JSON.stringify({ icons: [{ src: '/manifest-icon.png', sizes: '192x192', type: 'image/png' }] }));
    return;
  }
  if (req.url === '/icon.png' || req.url === '/manifest-icon.png') {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(fixtures.PNG_1X1);
    return;
  }
  if (req.url === '/icon.svg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    res.end(fixtures.SVG);
    return;
  }
  if (req.url === '/favicon.ico') {
    res.writeHead(200, { 'Content-Type': 'image/x-icon' });
    res.end(fixtures.ICO_1X1);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/html' });
  res.end('not found');
}

async function makeServer() {
  const state = { hits: {}, port: 0 };
  const server = http.createServer((req, res) => handler(req, res, state));
  state.port = await listen(server);
  return { server, state };
}

test('discovers an HTML-declared icon and caches it', async () => {
  const { server, state } = await makeServer();
  const dir = await cacheDir();
  try {
    const result = await discoverFavicon(`http://public.example.org:${state.port}/page-html`, {
      client: clientFor(state.port), allowedPorts: [state.port], cacheDir: dir,
    });
    assert.equal(result.format, 'png');
    assert.match(result.icon, /^favicons\/[a-f0-9]{64}\.png$/);
    assert.equal(state.hits['/icon.png'], 1);
    assert.equal((await fs.stat(path.join(dir, result.icon.slice('favicons/'.length)))).size, fixtures.PNG_1X1.length);
  } finally {
    await close(server);
  }
});

test('discovers a manifest icon relative to the manifest URL', async () => {
  const { server, state } = await makeServer();
  const dir = await cacheDir();
  try {
    const result = await discoverFavicon(`http://public.example.org:${state.port}/page-manifest`, {
      client: clientFor(state.port), allowedPorts: [state.port], cacheDir: dir,
    });
    assert.equal(result.format, 'png');
    assert.equal(state.hits['/manifest.json'], 1);
    assert.equal(state.hits['/manifest-icon.png'], 1);
  } finally {
    await close(server);
  }
});

test('falls back to root /favicon.ico when no declaration exists', async () => {
  const { server, state } = await makeServer();
  const dir = await cacheDir();
  try {
    const result = await discoverFavicon(`http://public.example.org:${state.port}/page-root`, {
      client: clientFor(state.port), allowedPorts: [state.port], cacheDir: dir,
    });
    assert.equal(result.format, 'ico');
    assert.equal(state.hits['/favicon.ico'], 1);
  } finally {
    await close(server);
  }
});

test('does not download explicit SVG candidates', async () => {
  const { server, state } = await makeServer();
  const dir = await cacheDir();
  try {
    const result = await discoverFavicon(`http://public.example.org:${state.port}/page-svg`, {
      client: clientFor(state.port), allowedPorts: [state.port], cacheDir: dir,
    });
    assert.equal(result.format, 'ico'); // root fallback, not the SVG declaration
    assert.equal(state.hits['/icon.svg'], undefined);
  } finally {
    await close(server);
  }
});

test('does not contact a private icon URL declared in HTML; root fallback works', async () => {
  const { server, state } = await makeServer();
  const dir = await cacheDir();
  try {
    const result = await discoverFavicon(`http://public.example.org:${state.port}/page-private-icon`, {
      client: clientFor(state.port), allowedPorts: [state.port], cacheDir: dir,
    });
    assert.equal(result.format, 'ico');
    assert.equal(state.hits['/secret.png'], undefined);
    assert.equal(state.hits['/favicon.ico'], 1);
  } finally {
    await close(server);
  }
});

test('does not contact a private manifest URL; root fallback works', async () => {
  const { server, state } = await makeServer();
  const dir = await cacheDir();
  try {
    const result = await discoverFavicon(`http://public.example.org:${state.port}/page-private-manifest`, {
      client: clientFor(state.port), allowedPorts: [state.port], cacheDir: dir,
    });
    assert.equal(result.format, 'ico');
    assert.equal(state.hits['/manifest.json'], undefined);
    assert.equal(state.hits['/favicon.ico'], 1);
  } finally {
    await close(server);
  }
});

test('AbortSignal stops page discovery', async () => {
  const server = http.createServer((req, res) => {
    // Never respond; the client must abort.
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.write('<html>');
  });
  const port = await listen(server);
  const dir = await cacheDir();
  const controller = new AbortController();
  try {
    const pending = discoverFavicon(`http://public.example.org:${port}/slow`, {
      client: clientFor(port), allowedPorts: [port], cacheDir: dir,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 50);
    await assert.rejects(
      pending,
      (err) => err.code === 'UPSTREAM_ERROR' && err.message === 'Request aborted'
    );
  } finally {
    await close(server);
  }
});

test('propagates DNS SERVER_BUSY instead of falling back to ICON_NOT_FOUND', async () => {
  const { createDnsWorkLimiter } = require('../dns');
  const limiter = createDnsWorkLimiter(1);
  assert.equal(limiter.tryAcquire(), true);
  const client = createHttpClient({
    testMode: true,
    allowedPorts: [12345],
    assertAddress: () => {},
    lookup: async () => [],
    dnsLimiter: limiter,
  });
  try {
    await assert.rejects(
      discoverFavicon('http://public.example.org:12345/', { client, allowedPorts: [12345] }),
      (err) => err.code === 'SERVER_BUSY'
    );
  } finally {
    limiter.release();
  }
});
