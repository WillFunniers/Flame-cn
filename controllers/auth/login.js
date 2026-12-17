const crypto = require('node:crypto');
const asyncWrapper = require('../../middleware/asyncWrapper');
const ErrorResponse = require('../../utils/ErrorResponse');
const signToken = require('../../utils/signToken');

const MAX_PASSWORD_LENGTH = 1024;
const DURATION_RE = /^(\d{1,3})([smhdwy])$/;
const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800, y: 31536000 };
const MAX_DURATION_SECONDS = 365 * 86400;

function secureEqual(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string') return false;
  if (!candidate || !expected || candidate.length > MAX_PASSWORD_LENGTH) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function validDuration(duration) {
  if (typeof duration !== 'string') return false;
  const match = DURATION_RE.exec(duration);
  if (!match) return false;
  const seconds = Number(match[1]) * UNIT_SECONDS[match[2]];
  return seconds > 0 && seconds <= MAX_DURATION_SECONDS;
}

// @desc      Login user
// @route     POST /api/auth/
// @access    Public
const login = asyncWrapper(async (req, res, next) => {
  const { password, duration } = req.body;
  const expected = String(process.env.PASSWORD || '');

  if (!validDuration(duration)) {
    return next(new ErrorResponse('Invalid credentials', 400, 'INVALID_BODY'));
  }

  if (!secureEqual(password, expected)) {
    return next(new ErrorResponse('Invalid credentials', 401));
  }

  const token = signToken(duration);

  res.status(200).json({
    success: true,
    data: { token },
  });
});

module.exports = login;
