'use strict';

const SOURCE_WEIGHT = Object.freeze({
  'html-icon': 30,
  manifest: 30,
  'html-apple': 20,
  probe: 10,
});

const SOURCE_RANK = Object.freeze({
  'html-icon': 0,
  manifest: 1,
  'html-apple': 2,
  probe: 3,
});

const UNSUPPORTED_TYPES = new Set([
  'image/svg+xml',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/bmp',
]);

function maxDimension(sizes) {
  if (!Array.isArray(sizes) || sizes.length === 0) return null;
  if (sizes.some((s) => s && s.any)) return 96; // treat "any" as a good scalar
  let max = 0;
  for (const size of sizes) {
    if (!size) continue;
    max = Math.max(max, Number(size.w) || 0, Number(size.h) || 0);
  }
  return max || null;
}

function sizeBonus(dimension) {
  if (!dimension) return 0;
  if (dimension >= 64 && dimension <= 192) return 15;
  if (dimension >= 32) return 5;
  if (dimension >= 16) return -10;
  return -5; // > 192
}

/**
 * Deterministic candidate score.
 * Unknown/unsupported declared types are not rejected except for explicit
 * unsupported image types; the downloader still validates magic bytes.
 */
function scoreCandidate(candidate) {
  if (!candidate || !candidate.url) return -Infinity;
  const type = String(candidate.type || '').toLowerCase().split(';')[0].trim();
  if (UNSUPPORTED_TYPES.has(type)) return -Infinity;

  let score = SOURCE_WEIGHT[candidate.source] || 0;
  const dimension = maxDimension(candidate.sizes);
  score += sizeBonus(dimension);
  if (candidate.purpose && candidate.purpose.split(/\s+/).includes('maskable')) score -= 10;
  if (type === 'image/png' || type === 'image/x-icon' || type === 'image/vnd.microsoft.icon' || type === 'image/jpeg') {
    score += 5;
  }
  return score;
}

function closeness(dimension) {
  if (!dimension) return Number.POSITIVE_INFINITY;
  if (dimension >= 64 && dimension <= 192) return dimension - 64;
  if (dimension < 64) return 64 - dimension;
  return dimension - 192;
}

function compareCandidates(a, b) {
  const scoreDiff = scoreCandidate(b) - scoreCandidate(a);
  if (scoreDiff) return scoreDiff;

  const sourceDiff = (SOURCE_RANK[a.source] || 0) - (SOURCE_RANK[b.source] || 0);
  if (sourceDiff) return sourceDiff;

  const sizeDiff = closeness(maxDimension(a.sizes)) - closeness(maxDimension(b.sizes));
  if (sizeDiff) return sizeDiff;

  const aHttps = String(a.url).startsWith('https://') ? 0 : 1;
  const bHttps = String(b.url).startsWith('https://') ? 0 : 1;
  if (aHttps !== bHttps) return aHttps - bHttps;
  return String(a.url).length - String(b.url).length;
}

/**
 * Deduplicate and rank candidates. Explicit unsupported image types are
 * filtered before any download; the downloader is still the final authority.
 */
function rankCandidates(candidates, options = {}) {
  const max = options.max || 12;
  const seen = new Set();
  const unique = [];
  for (const candidate of candidates || []) {
    if (!candidate || !candidate.url || seen.has(candidate.url)) continue;
    if (!Number.isFinite(scoreCandidate(candidate))) continue;
    seen.add(candidate.url);
    unique.push(candidate);
  }
  unique.sort(compareCandidates);
  return unique.slice(0, max);
}

module.exports = {
  SOURCE_WEIGHT,
  SOURCE_RANK,
  UNSUPPORTED_TYPES,
  maxDimension,
  scoreCandidate,
  rankCandidates,
};
