'use strict';

const express = require('express');
const router = express.Router();
const { auth, requireAuth } = require('../middleware');
const wallpaperUpload = require('../middleware/wallpaperUpload');
const { status, upload, reset } = require('../controllers/wallpaper');

router.get('/', status);
router.post('/', auth, requireAuth, wallpaperUpload, upload);
router.delete('/', auth, requireAuth, reset);

module.exports = router;
