const db = require('../db/pool');
const HttpError = require('../utils/httpError');

async function getActiveSubject(subjectId) {
  const { rows } = await db.query('SELECT id, name FROM subjects WHERE id = $1 AND is_active', [subjectId]);
  if (!rows[0]) throw new HttpError(404, 'Materia nu există');
  return rows[0];
}

// Profesorul poate gestiona doar materiile la care este asociat; adminul poate gestiona orice materie.
async function assertCanManageSubject(user, subjectId) {
  await getActiveSubject(subjectId);
  if (user.role === 'admin') return;
  if (user.role === 'teacher') {
    const { rowCount } = await db.query(
      'SELECT 1 FROM subject_teachers WHERE subject_id = $1 AND user_id = $2', [subjectId, user.id]);
    if (rowCount) return;
  }
  throw new HttpError(403, 'Nu sunteți asociat acestei materii');
}

module.exports = { getActiveSubject, assertCanManageSubject };
