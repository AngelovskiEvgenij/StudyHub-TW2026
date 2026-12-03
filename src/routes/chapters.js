const express = require('express');
const db = require('../db/pool');
const HttpError = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');
const { validate, idParam } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');
const { assertCanManageSubject } = require('../services/accessService');

const router = express.Router();
router.use(requireRole('teacher', 'admin'));

async function loadChapter(user, id) {
  const { rows } = await db.query('SELECT id, subject_id FROM chapters WHERE id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'Capitolul nu există');
  await assertCanManageSubject(user, rows[0].subject_id);
  return rows[0];
}

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  await loadChapter(req.user, id);
  const { name } = validate(req.body).string('name', { max: 100, label: 'Numele capitolului' }).done();
  const { rows } = await db.query('UPDATE chapters SET name = $1 WHERE id = $2 RETURNING id, name, position', [name, id]);
  res.json(rows[0]);
}));

// Un capitol cu întrebări active nu poate fi șters.
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  await loadChapter(req.user, id);
  const used = await db.query('SELECT 1 FROM questions WHERE chapter_id = $1 LIMIT 1', [id]);
  if (used.rowCount) throw new HttpError(409, 'Capitolul conține întrebări și nu poate fi șters');
  await db.query('DELETE FROM chapters WHERE id = $1', [id]);
  res.status(204).end();
}));

module.exports = router;
