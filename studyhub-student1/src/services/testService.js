const db = require('../db/pool');
const HttpError = require('../utils/httpError');
const { getActiveSubject } = require('./accessService');

const MAX_QUESTIONS = 50;

// Generează un test de exersare cu întrebări aleatorii și deschide imediat o rezolvare (attempt).
async function generatePractice(user, { subjectId, chapterIds, count }) {
  const subject = await getActiveSubject(subjectId);

  return db.withTransaction(async (client) => {
    const params = [subjectId];
    let chapterFilter = '';
    if (chapterIds.length) {
      const valid = await client.query(
        'SELECT id FROM chapters WHERE subject_id = $1 AND id = ANY($2::int[])', [subjectId, chapterIds]);
      if (valid.rowCount !== chapterIds.length) {
        throw new HttpError(400, 'Date invalide', [{ field: 'chapterIds', message: 'Unele capitole nu aparțin materiei' }]);
      }
      params.push(chapterIds);
      chapterFilter = 'AND q.chapter_id = ANY($2::int[])';
    }

    const available = await client.query(
      `SELECT COUNT(*)::int AS n FROM questions q JOIN chapters c ON c.id = q.chapter_id
        WHERE c.subject_id = $1 AND q.is_active ${chapterFilter}`, params);
    const n = available.rows[0].n;
    if (n === 0) throw new HttpError(400, 'Nu există întrebări pentru selecția aleasă');
    if (n < count) {
      throw new HttpError(400, `Sunt disponibile doar ${n} întrebări`, [{ field: 'count', message: `Alegeți cel mult ${n}` }]);
    }

    params.push(count);
    const picked = await client.query(
      `SELECT q.id FROM questions q JOIN chapters c ON c.id = q.chapter_id
        WHERE c.subject_id = $1 AND q.is_active ${chapterFilter}
        ORDER BY random() LIMIT $${params.length}`, params);

    const test = await client.query(
      `INSERT INTO tests (subject_id, created_by, title, type) VALUES ($1, $2, $3, 'practice') RETURNING id`,
      [subjectId, user.id, `Exersare – ${subject.name}`]);
    const testId = test.rows[0].id;
    for (let i = 0; i < picked.rows.length; i++) {
      await client.query('INSERT INTO test_questions (test_id, question_id, position) VALUES ($1, $2, $3)',
        [testId, picked.rows[i].id, i + 1]);
    }
    const attempt = await client.query(
      'INSERT INTO attempts (test_id, student_id, total_count) VALUES ($1, $2, $3) RETURNING id',
      [testId, user.id, picked.rows.length]);
    return attempt.rows[0].id;
  });
}

async function loadAttempt(clientOrDb, attemptId, { lock = false } = {}) {
  const { rows } = await clientOrDb.query(
    `SELECT a.id, a.test_id AS "testId", a.student_id AS "studentId", a.started_at AS "startedAt",
            a.finished_at AS "finishedAt", a.correct_count AS "correct", a.total_count AS "total",
            t.title, t.subject_id AS "subjectId", t.time_limit_seconds AS "timeLimitSeconds"
       FROM attempts a JOIN tests t ON t.id = a.test_id
      WHERE a.id = $1 ${lock ? 'FOR UPDATE OF a' : ''}`, [attemptId]);
  return rows[0];
}

function assertOwner(user, attempt) {
  // Un ID străin răspunde la fel ca un ID inexistent, ca să nu dezvăluie existența rezolvărilor altora.
  if (!attempt || (attempt.studentId !== user.id && user.role !== 'admin')) throw new HttpError(404, 'Rezolvarea nu există');
}

// Întrebările testului; răspunsul corect și explicația sunt incluse doar după trimitere.
async function loadQuestions(attemptId, testId, finished) {
  const { rows } = await db.query(
    `SELECT q.id, q.text, q.difficulty, q.explanation, c.name AS "chapterName", tq.position,
            aa.selected_option_id AS "selectedOptionId", aa.is_correct AS "isCorrect",
            json_agg(json_build_object('id', o.id, 'text', o.text, 'isCorrect', o.is_correct) ORDER BY o.position) AS options
       FROM test_questions tq
       JOIN questions q ON q.id = tq.question_id
       JOIN chapters c ON c.id = q.chapter_id
       JOIN answer_options o ON o.question_id = q.id
       LEFT JOIN attempt_answers aa ON aa.attempt_id = $1 AND aa.question_id = q.id
      WHERE tq.test_id = $2
      GROUP BY q.id, c.name, tq.position, aa.selected_option_id, aa.is_correct
      ORDER BY tq.position`, [attemptId, testId]);

  return rows.map((q) => {
    const base = { id: q.id, position: q.position, text: q.text, difficulty: q.difficulty, chapterName: q.chapterName };
    if (!finished) return { ...base, options: q.options.map((o) => ({ id: o.id, text: o.text })) };
    const correct = q.options.find((o) => o.isCorrect);
    return {
      ...base,
      options: q.options.map((o) => ({ id: o.id, text: o.text })),
      selectedOptionId: q.selectedOptionId,
      correctOptionId: correct ? correct.id : null,
      isCorrect: q.isCorrect === true,
      explanation: q.explanation,
    };
  });
}

async function getAttempt(user, attemptId) {
  const attempt = await loadAttempt(db, attemptId);
  assertOwner(user, attempt);
  const finished = Boolean(attempt.finishedAt);
  const questions = await loadQuestions(attempt.id, attempt.testId, finished);
  const result = {
    id: attempt.id, title: attempt.title, subjectId: attempt.subjectId,
    startedAt: attempt.startedAt, finishedAt: attempt.finishedAt, total: attempt.total, questions,
  };
  if (finished) {
    result.correct = attempt.correct;
    result.percent = Math.round((attempt.correct / attempt.total) * 100);
  }
  return result;
}

function checkAnswers(body) {
  const answers = body && body.answers;
  if (!Array.isArray(answers) || answers.length > MAX_QUESTIONS) {
    throw new HttpError(400, 'Date invalide', [{ field: 'answers', message: 'Lista de răspunsuri lipsește sau este prea lungă' }]);
  }
  const seen = new Set();
  return answers.map((a, i) => {
    const questionId = a && a.questionId;
    const optionId = a && a.optionId;
    if (!Number.isInteger(questionId) || questionId < 1 || (optionId !== null && optionId !== undefined && (!Number.isInteger(optionId) || optionId < 1))) {
      throw new HttpError(400, 'Date invalide', [{ field: `answers[${i}]`, message: 'questionId și optionId trebuie să fie ID-uri valide' }]);
    }
    if (seen.has(questionId)) throw new HttpError(400, 'Date invalide', [{ field: `answers[${i}]`, message: 'Întrebare trimisă de două ori' }]);
    seen.add(questionId);
    return { questionId, optionId: optionId ?? null };
  });
}

// Corectarea se face exclusiv pe server; o rezolvare se poate trimite o singură dată.
async function submit(user, attemptId, body) {
  const answers = checkAnswers(body);

  await db.withTransaction(async (client) => {
    const attempt = await loadAttempt(client, attemptId, { lock: true });
    assertOwner(user, attempt);
    if (attempt.studentId !== user.id) throw new HttpError(403, 'Doar studentul poate trimite propria rezolvare');
    if (attempt.finishedAt) throw new HttpError(409, 'Testul a fost deja trimis');
    if (attempt.timeLimitSeconds) {
      const deadline = new Date(attempt.startedAt).getTime() + (attempt.timeLimitSeconds + 5) * 1000;
      if (Date.now() > deadline) throw new HttpError(409, 'Timpul pentru acest test a expirat');
    }

    const { rows } = await client.query(
      `SELECT tq.question_id AS "questionId", o.id AS "optionId", o.is_correct AS "isCorrect"
         FROM test_questions tq JOIN answer_options o ON o.question_id = tq.question_id
        WHERE tq.test_id = $1`, [attempt.testId]);
    const byQuestion = new Map();
    for (const r of rows) {
      if (!byQuestion.has(r.questionId)) byQuestion.set(r.questionId, new Map());
      byQuestion.get(r.questionId).set(r.optionId, r.isCorrect);
    }

    const given = new Map();
    answers.forEach((a, i) => {
      const options = byQuestion.get(a.questionId);
      if (!options) throw new HttpError(400, 'Date invalide', [{ field: `answers[${i}]`, message: 'Întrebarea nu face parte din test' }]);
      if (a.optionId !== null && !options.has(a.optionId)) {
        throw new HttpError(400, 'Date invalide', [{ field: `answers[${i}]`, message: 'Varianta nu aparține întrebării' }]);
      }
      given.set(a.questionId, a.optionId);
    });

    let correct = 0;
    for (const [questionId, options] of byQuestion) {
      const optionId = given.has(questionId) ? given.get(questionId) : null; // fără răspuns = greșit
      const isCorrect = optionId !== null && options.get(optionId) === true;
      if (isCorrect) correct++;
      await client.query(
        'INSERT INTO attempt_answers (attempt_id, question_id, selected_option_id, is_correct) VALUES ($1, $2, $3, $4)',
        [attempt.id, questionId, optionId, isCorrect]);
    }
    await client.query('UPDATE attempts SET finished_at = NOW(), correct_count = $1 WHERE id = $2', [correct, attempt.id]);
  });

  return getAttempt(user, attemptId);
}

module.exports = { generatePractice, getAttempt, submit, MAX_QUESTIONS };
