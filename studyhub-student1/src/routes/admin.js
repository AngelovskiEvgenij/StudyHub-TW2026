const express = require('express');
const db = require('../db/pool');
const HttpError = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');
const { validate, idParam } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('admin'));

router.get('/users', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const pageSize = 25;
  const search = `%${String(req.query.search || '').slice(0, 100)}%`;
  const { role } = validate(req.query).oneOf('role', ['student', 'teacher', 'admin'], { optional: true, label: 'Rolul' }).done();
  const where = '(email ILIKE $1 OR full_name ILIKE $1) AND ($2::user_role IS NULL OR role = $2)';
  const total = await db.query(`SELECT COUNT(*)::int AS n FROM users WHERE ${where}`, [search, role]);
  const { rows } = await db.query(
    `SELECT id, email, full_name AS "fullName", role, is_active AS "isActive", created_at AS "createdAt"
       FROM users WHERE ${where}
      ORDER BY id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, [search, role]);
  res.json({ items: rows, page, pageSize, total: total.rows[0].n });
}));

// Schimbare rol / activare. Adminul nu se poate retrograda sau dezactiva singur.
router.put('/users/:id', asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  const v = validate(req.body).oneOf('role', ['student', 'teacher', 'admin'], { optional: true, label: 'Rolul' });
  if (req.body.isActive !== undefined && typeof req.body.isActive !== 'boolean') v.add('isActive', 'isActive trebuie să fie true sau false');
  const { role } = v.done();
  const isActive = req.body.isActive;
  if (id === req.user.id && ((role && role !== 'admin') || isActive === false)) {
    throw new HttpError(409, 'Nu vă puteți retrage propriul rol de administrator sau dezactiva propriul cont');
  }
  const { rows } = await db.query(
    `UPDATE users SET role = COALESCE($1, role), is_active = COALESCE($2, is_active) WHERE id = $3
     RETURNING id, email, full_name AS "fullName", role, is_active AS "isActive"`, [role, isActive ?? null, id]);
  if (!rows[0]) throw new HttpError(404, 'Utilizatorul nu există');
  // Un cont care nu mai este profesor pierde asocierile cu materiile.
  if (rows[0].role !== 'teacher') await db.query('DELETE FROM subject_teachers WHERE user_id = $1', [id]);
  res.json(rows[0]);
}));

router.get('/import-logs', asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT l.id, l.filename, l.imported, l.skipped, l.rejected, l.created_at AS "createdAt",
            u.email AS "userEmail", s.name AS "subjectName"
       FROM import_logs l JOIN users u ON u.id = l.user_id JOIN subjects s ON s.id = l.subject_id
      ORDER BY l.created_at DESC LIMIT 100`);
  res.json(rows);
}));

module.exports = router;
