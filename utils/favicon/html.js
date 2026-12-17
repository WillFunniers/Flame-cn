'use strict';

const { normalizeTarget } = require('./url');

function decodeEntities(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'");
}

function findTagEnd(html, start) {
  let quote = null;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function parseAttributes(tagText) {
  const attrs = {};
  let i = 0;
  while (i < tagText.length && !/[\s/>]/.test(tagText[i])) i += 1;
  if (i >= tagText.length) return attrs;
  while (i < tagText.length) {
    while (i < tagText.length && /\s/.test(tagText[i])) i += 1;
    if (i >= tagText.length || tagText[i] === '>' || tagText[i] === '/') break;
    const nameStart = i;
    while (i < tagText.length && !/[\s=/>]/.test(tagText[i])) i += 1;
    const name = tagText.slice(nameStart, i).toLowerCase();
    while (i < tagText.length && /\s/.test(tagText[i])) i += 1;
    let value = '';
    if (tagText[i] === '=') {
      i += 1;
      while (i < tagText.length && /\s/.test(tagText[i])) i += 1;
      if (tagText[i] === '"' || tagText[i] === "'") {
        const quote = tagText[i];
        i += 1;
        const start = i;
        while (i < tagText.length && tagText[i] !== quote) i += 1;
        value = tagText.slice(start, i);
        i += 1;
      } else {
        const start = i;
        while (i < tagText.length && !/[\s>]/.test(tagText[i])) i += 1;
        value = tagText.slice(start, i);
      }
    }
    if (name && !(name in attrs)) attrs[name] = decodeEntities(value);
  }
  return attrs;
}

function parseSizes(raw) {
  if (!raw) return [];
  if (/\bany\b/i.test(raw)) return [{ any: true, w: null, h: null }];
  const sizes = [];
  const re = /(\d+)\s*[xX]\s*(\d+)/g;
  let match;
  while ((match = re.exec(raw))) {
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (w > 0 && h > 0) sizes.push({ any: false, w, h });
  }
  return sizes;
}

function resolveHttpUrl(href, base, options = {}) {
  if (!href) return null;
  const raw = String(href).trim();
  if (!raw || /^(data|blob|javascript|file|ftp):/i.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // Reuse the production URL policy (ports, host suffixes, query drop).
    return normalizeTarget(url.href, { allowedPorts: options.allowedPorts }).href;
  } catch (_) {
    return null;
  }
}

function relTokens(value) {
  return String(value || '').toLowerCase().split(/\s+/).filter(Boolean);
}

function classifyRel(rel) {
  const tokens = relTokens(rel);
  if (tokens.includes('icon')) return 'html-icon';
  if (tokens.includes('shortcut') && tokens.includes('icon')) return 'html-icon';
  if (tokens.includes('apple-touch-icon')) return 'html-apple';
  if (tokens.includes('apple-touch-icon-precomposed')) return 'html-apple';
  if (tokens.includes('manifest')) return 'manifest';
  return null;
}

/**
 * Parse only <base> and <link> tags. No script execution, no iframe fetch, no
 * arbitrary resource loading. Scan is linear and bounded by the caller's HTML
 * size limit.
 */
function parseFaviconHtml(html, pageUrl, options = {}) {
  const source = String(html || '');
  const lower = source.toLowerCase();
  const result = { icons: [], manifestUrl: null, baseUrl: pageUrl };
  let i = 0;

  while (i < source.length) {
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      i = end === -1 ? source.length : end + 3;
      continue;
    }
    const rest = lower.slice(i, i + 8);
    if (rest.startsWith('<script')) {
      const end = lower.indexOf('</script', i + 7);
      i = end === -1 ? source.length : end + 8;
      continue;
    }
    if (rest.startsWith('<style')) {
      const end = lower.indexOf('</style', i + 6);
      i = end === -1 ? source.length : end + 7;
      continue;
    }

    const isLink = lower.startsWith('<link', i) && /[\s/>]/.test(source[i + 5] || '>');
    const isBase = lower.startsWith('<base', i) && /[\s/>]/.test(source[i + 5] || '>');
    if (!isLink && !isBase) {
      i += 1;
      continue;
    }

    const end = findTagEnd(source, i + 5);
    if (end === -1) break;
    const attrs = parseAttributes(source.slice(i, end + 1));

    if (isBase) {
      const base = resolveHttpUrl(attrs.href, pageUrl, options);
      if (base && result.baseUrl === pageUrl) result.baseUrl = base;
    } else {
      const role = classifyRel(attrs.rel);
      const href = resolveHttpUrl(attrs.href, result.baseUrl || pageUrl, options);
      if (role === 'manifest') {
        if (href && !result.manifestUrl) result.manifestUrl = href;
      } else if (role && href) {
        result.icons.push({
          url: href,
          role,
          source: role,
          type: String(attrs.type || '').trim().toLowerCase(),
          sizes: parseSizes(attrs.sizes),
          color: attrs.color || '',
        });
      }
    }
    i = end + 1;
  }

  return result;
}

function parseManifestIcons(json, manifestUrl, options = {}) {
  const icons = [];
  if (!json || !Array.isArray(json.icons)) return icons;
  for (const entry of json.icons.slice(0, 20)) {
    if (!entry || typeof entry.src !== 'string') continue;
    const url = resolveHttpUrl(entry.src, manifestUrl, options);
    if (!url) continue;
    const purpose = String(entry.purpose || '').toLowerCase();
    if (purpose.split(/\s+/).includes('monochrome')) continue;
    icons.push({
      url,
      role: 'manifest',
      source: 'manifest',
      type: String(entry.type || '').trim().toLowerCase(),
      sizes: parseSizes(entry.sizes),
      purpose,
    });
  }
  return icons;
}

module.exports = {
  decodeEntities,
  parseAttributes,
  parseSizes,
  parseFaviconHtml,
  parseManifestIcons,
  resolveHttpUrl,
};
