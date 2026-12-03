const express = require('express');
const bcrypt = require('bcrypt');
const rateLimit = require('express-rate-limit');
const db = require('../db/pool');
const config = require('../config');
const HttpError = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');
const { validate } = require('../utils/validate');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Limitează încercările de autentificare/înregistrare (protecție brute force).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.env === 'test' ? 1000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Prea multe încercări. Încercați din nou peste câteva minute.' },
});

// Hash fix folosit când emailul nu există, ca timpul de răspuns să nu dezvăluie conturile existente.
const DUMMY_HASH = bcrypt.hashSync('parola-inexistenta', 10);

const publicUser = (u) => ({ id: u.id, email: u.email, fullName: u.full_name, role: u.role });

function checkPassword(v, field = 'password') {
  v.string(field, { min: 8, max: 72, label: 'Parola' });
  const p = v.values[field];
  if (p && !(/[A-Za-z]/.test(p) && /\d/.test(p))) {
    delete v.values[field];
    v.add(field, 'Parola trebuie să conțină cel puțin o literă și o cifră');
  }
}

// Regenerarea sesiunii la autentificare previne „session fixation”.
function startSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

router.post('/register', authLimiter, asyncHandler(async (req, res) => {
  const v = validate(req.body).email('email').string('fullName', { min: 2, max: 100, label: 'Numele' });
  checkPassword(v);
  const { email, fullName, password } = v.done();

  const hash = await bcrypt.hash(password, config.bcryptCost);
  const { rows } = await db.query(
    `INSERT INTO users (email, full_name, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING id, email, full_name, role`, [email, fullName, hash]);
  if (!rows[0]) throw new HttpError(409, 'Există deja un cont cu acest email');

  await startSession(req, rows[0].id);
  res.status(201).json({ user: publicUser(rows[0]) });
}));

router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  const { email, password } = validate(req.body).email('email').string('password', { max: 72, label: 'Parola' }).done();
  const { rows } = await db.query('SELECT id, email, full_name, role, password_hash, is_active FROM users WHERE email = $1', [email]);
  const user = rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email sau parolă incorecte');
  if (!user.is_active) throw new HttpError(403, 'Cont dezactivat');

  await startSession(req, user.id);
  res.json({ user: publicUser(user) });
}));

router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('studyhub.sid');
    res.status(204).end();
  });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.put('/password', requireAuth, authLimiter, asyncHandler(async (req, res) => {
  const v = validate(req.body).string('currentPassword', { max: 72, label: 'Parola curentă' });
  checkPassword(v, 'newPassword');
  const { currentPassword, newPassword } = v.done();
  const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
    throw new HttpError(400, 'Date invalide', [{ field: 'currentPassword', message: 'Parola curentă este greșită' }]);
  }
  await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(newPassword, config.bcryptCost), req.user.id]);
  res.status(204).end();
}));

module.exports = router;
