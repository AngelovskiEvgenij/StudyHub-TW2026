const HttpError = require('../utils/httpError');
const config = require('../config');

function notFound(req, res, next) {
  next(new HttpError(404, 'Endpoint inexistent'));
}

// Răspuns unitar de eroare: { error, details? }. Erorile neprevăzute devin 500 cu mesaj generic.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    const body = { error: err.message };
    if (err.details) body.details = err.details;
    return res.status(err.status).json(body);
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON invalid' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Cererea este prea mare' });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Fișierul depășește 2 MB' });
  if (err.code === '23505') return res.status(409).json({ error: 'Înregistrarea există deja' });
  if (err.code === '23503') return res.status(409).json({ error: 'Resursa este folosită în altă parte' });

  if (config.env !== 'test') console.error(err);
  res.status(500).json({ error: 'Eroare internă a serverului' });
}

module.exports = { notFound, errorHandler };
