const db = require('../db/pool');
const HttpError = require('../utils/httpError');

// Încarcă utilizatorul din sesiune și verifică dacă contul este încă activ.
async function requireAuth(req, res, next) {
  try {
    const userId = req.session && req.session.userId;
    if (!userId) throw new HttpError(401, 'Autentificare necesară');
    const { rows } = await db.query(
      'SELECT id, email, full_name, role, is_active FROM users WHERE id = $1', [userId]);
    const user = rows[0];
    if (!user || !user.is_active) {
      req.session.destroy(() => {});
      throw new HttpError(401, 'Sesiunea nu mai este validă');
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

// Permite accesul doar rolurilor indicate (verificare pe server, indiferent de interfață).
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'Nu aveți drepturi pentru această operație'));
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
