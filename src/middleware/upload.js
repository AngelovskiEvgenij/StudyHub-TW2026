const multer = require('multer');
const config = require('../config');

// Fișierul este ținut doar în memorie (nu se salvează pe disc) și limitat la 2 MB.
module.exports = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.csvMaxBytes, files: 1 },
});
