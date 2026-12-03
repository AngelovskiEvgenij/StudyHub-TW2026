const HttpError = require('../utils/httpError');
const config = require('../config');

// Protecție CSRF: pe cererile care modifică date, antetul Origin (dacă există) trebuie să fie
// originea aplicației. Împreună cu cookie-ul SameSite=Lax, blochează cererile trimise de alte site-uri.
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

module.exports = function sameOrigin(req, res, next) {
  if (SAFE.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // clienți non-browser (curl, teste); browserele trimit Origin la POST/PUT/DELETE
  const expected = config.allowedOrigin || `${req.protocol}://${req.get('host')}`;
  if (origin !== expected) return next(new HttpError(403, 'Origine nepermisă'));
  next();
};
