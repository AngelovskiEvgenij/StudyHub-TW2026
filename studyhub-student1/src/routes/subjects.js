const express = require('express');
const db = require('../db/pool');
const HttpError = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');
const { validate, idParam } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');
const { assertCanManageSubject, getActiveSubject } = require('../services/accessService');
const questionService = require('../services/questionService');
const csvService = require('../services/csvService');
const upload = require('../middleware/upload');

const router = express.Router();
const staff = requireRole('teacher', 'admin');

// Studenții și adminii văd toate materiile active; profesorii primesc și câmpul canManage.
router.get('/', asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT s.id, s.name, s.description,
            EXISTS (SELECT 1 FROM subject_teachers st WHERE st.subject_id = s.id AND st.user_id = $1) AS "isTeacher",
            (SELECT COUNT(*)::int FROM questions q JOIN chapters c ON c.id = q.chapter_id
              WHERE c.subject_id = s.id AND q.is_active) AS "questionCount"
       FROM subjects s WHERE s.is_active ORDER BY s.name`, [req.user.id]);
  res.json(rows.map(({ isTeacher, ...s }) => ({ ...s, canManage: req.user.role === 'admin' || isTeacher })));
}));

router.post('/', requireRole('admin'), asyncHandler(async (req, res) => {
  const { name, description } = validate(req.body)
    .string('name', { min: 2, max: 100, label: 'Numele' })
    .string('description', { max: 500, optional: true, label: 'Descrierea' }).done();
  const { rows } = await db.query('INSERT INTO subjects (name, description) VALUES ($1, $2) RETURNING id, name, description', [name, description]);
  res.status(201).json(rows[0]);
}));

router.put('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  const { name, description } = validate(req.body)
    .string('name', { min: 2, max: 100, label: 'Numele' })
    .string('description', { max: 500, optional: true, label: 'Descrierea' }).done();
  const { rows } = await db.query('UPDATE subjects SET name = $1, description = $2 WHERE id = $3 AND is_active RETURNING id, name, description', [name, description, id]);
  if (!rows[0]) throw new HttpError(404, 'Materia nu există');
  res.json(rows[0]);
}));

// Dezactivare (nu ștergere fizică), ca istoricul rezultatelor să rămână.
router.delete('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const { rowCount } = await db.query('UPDATE subjects SET is_active = FALSE WHERE id = $1 AND is_active', [idParam(req.params.id)]);
  if (!rowCount) throw new HttpError(404, 'Materia nu există');
  res.status(204).end();
}));

router.get('/:id/teachers', requireRole('admin'), asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  await getActiveSubject(id);
  const { rows } = await db.query(
    `SELECT u.id, u.email, u.full_name AS "fullName" FROM subject_teachers st JOIN users u ON u.id = st.user_id
      WHERE st.subject_id = $1 ORDER BY u.full_name`, [id]);
  res.json(rows);
}));

router.put('/:id/teachers', requireRole('admin'), asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  const { teacherIds } = validate(req.body).intArray('teacherIds', { label: 'Lista de profesori' }).done();
  await getActiveSubject(id);
  await db.withTransaction(async (client) => {
    const valid = await client.query(`SELECT id FROM users WHERE id = ANY($1::int[]) AND role = 'teacher' AND is_active`, [teacherIds]);
    if (valid.rowCount !== teacherIds.length) throw new HttpError(400, 'Date invalide', [{ field: 'teacherIds', message: 'Unele ID-uri nu sunt profesori activi' }]);
    await client.query('DELETE FROM subject_teachers WHERE subject_id = $1', [id]);
    for (const t of teacherIds) await client.query('INSERT INTO subject_teachers (subject_id, user_id) VALUES ($1, $2)', [id, t]);
  });
  res.json({ subjectId: id, teacherIds });
}));

// --- Capitole ---
router.get('/:id/chapters', asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  await getActiveSubject(id);
  const { rows } = await db.query(
    `SELECT c.id, c.name, c.position,
            (SELECT COUNT(*)::int FROM questions q WHERE q.chapter_id = c.id AND q.is_active) AS "questionCount"
       FROM chapters c WHERE c.subject_id = $1 ORDER BY c.position, c.name`, [id]);
  res.json(rows);
}));

router.post('/:id/chapters', staff, asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  await assertCanManageSubject(req.user, id);
  const { name } = validate(req.body).string('name', { max: 100, label: 'Numele capitolului' }).done();
  const { rows } = await db.query(
    `INSERT INTO chapters (subject_id, name, position)
     VALUES ($1, $2, (SELECT COALESCE(MAX(position), 0) + 1 FROM chapters WHERE subject_id = $1))
     RETURNING id, name, position`, [id, name]);
  res.status(201).json(rows[0]);
}));

// --- Întrebări ---
router.get('/:id/questions', staff, asyncHandler(async (req, res) => {
  res.json(await questionService.list(req.user, idParam(req.params.id), req.query));
}));

router.post('/:id/questions', staff, asyncHandler(async (req, res) => {
  const id = await questionService.create(req.user, idParam(req.params.id), req.body);
  res.status(201).json(await questionService.getForManagement(req.user, id));
}));

// --- CSV ---
router.post('/:id/questions/import', staff, upload.single('file'), asyncHandler(async (req, res) => {
  res.json(await csvService.importQuestions(req.user, idParam(req.params.id), req.file));
}));

router.get('/:id/questions/export', staff, asyncHandler(async (req, res) => {
  const id = idParam(req.params.id);
  const csv = await csvService.exportQuestions(req.user, id);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="intrebari-materia-${id}.csv"`);
  res.send(csv);
}));

module.exports = router;
