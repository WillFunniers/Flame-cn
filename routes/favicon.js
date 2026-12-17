'use strict';

const express = require('express');
const router = express.Router();
const { auth, requireAuth, faviconRateLimit, faviconConcurrency } = require('../middleware');
const resolveFavicon = require('../controllers/favicons/resolveFavicon');

router.post(
  '/resolve',
  auth,
  requireAuth,
  faviconRateLimit(),
  faviconConcurrency(),
  resolveFavicon
);

module.exports = router;
