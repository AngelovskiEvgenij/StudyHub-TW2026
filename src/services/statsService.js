const db = require('../db/pool');

const WEAK_THRESHOLD = 60; // procent sub care un capitol este marcat „de recapitulat”

async function history(user, subjectId) {
  const params = [user.id];
  let filter = '';
  if (subjectId) { params.push(subjectId); filter = 'AND t.subject_id = $2'; }
  const { rows } = await db.query(
    `SELECT a.id, t.title, t.subject_id AS "subjectId", s.name AS "subjectName",
            a.finished_at AS "finishedAt", a.correct_count AS "correct", a.total_count AS "total",
            ROUND(100.0 * a.correct_count / a.total_count)::int AS percent
       FROM attempts a JOIN tests t ON t.id = a.test_id JOIN subjects s ON s.id = t.subject_id
      WHERE a.student_id = $1 AND a.finished_at IS NOT NULL ${filter}
      ORDER BY a.finished_at DESC`, params);
  return rows;
}

// Date pentru graficele de progres: evoluția scorurilor și procentul de reușită pe capitol.
async function progress(user, subjectId) {
  const timeline = await db.query(
    `SELECT a.id AS "attemptId", a.finished_at AS "finishedAt",
            ROUND(100.0 * a.correct_count / a.total_count)::int AS percent
       FROM attempts a JOIN tests t ON t.id = a.test_id
      WHERE a.student_id = $1 AND t.subject_id = $2 AND a.finished_at IS NOT NULL
      ORDER BY a.finished_at`, [user.id, subjectId]);

  const chapters = await db.query(
    `SELECT c.id AS "chapterId", c.name AS "chapterName",
            COUNT(*)::int AS answered,
            COUNT(*) FILTER (WHERE aa.is_correct)::int AS correct,
            ROUND(100.0 * COUNT(*) FILTER (WHERE aa.is_correct) / COUNT(*))::int AS percent
       FROM attempt_answers aa
       JOIN attempts a ON a.id = aa.attempt_id
       JOIN questions q ON q.id = aa.question_id
       JOIN chapters c ON c.id = q.chapter_id
      WHERE a.student_id = $1 AND c.subject_id = $2
      GROUP BY c.id, c.name, c.position
      ORDER BY c.position, c.name`, [user.id, subjectId]);

  return {
    subjectId,
    weakThreshold: WEAK_THRESHOLD,
    timeline: timeline.rows,
    chapters: chapters.rows.map((c) => ({ ...c, weak: c.percent < WEAK_THRESHOLD })),
  };
}

module.exports = { history, progress, WEAK_THRESHOLD };
