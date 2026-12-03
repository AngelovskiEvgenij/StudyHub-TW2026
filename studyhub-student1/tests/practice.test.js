const { pool, resetDb, login } = require('./helpers');

let student;
let other;

beforeAll(async () => {
  await resetDb();
  await pool.query(`UPDATE users SET is_active = TRUE`);
  student = await login('student@studyhub.test');
  other = await login('student2@studyhub.test');
});
afterAll(() => pool.end());

describe('UC-02 Rezolvare test (flux end-to-end)', () => {
  let attempt;

  test('T-T1 generare test cu 10 întrebări distincte, fără răspunsuri corecte', async () => {
    const res = await student.post('/api/tests/practice').send({ subjectId: 1, count: 10 });
    expect(res.status).toBe(201);
    attempt = res.body;
    const ids = attempt.questions.map((q) => q.id);
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
    const json = JSON.stringify(attempt);
    expect(json).not.toMatch(/isCorrect|correctOptionId|explanation/);
    const { rows } = await pool.query('SELECT total_count, finished_at FROM attempts WHERE id = $1', [attempt.id]);
    expect(rows[0]).toEqual({ total_count: 10, finished_at: null });
  });

  test('T-T2 mai multe întrebări decât sunt disponibile → 400 cu numărul disponibil', async () => {
    const res = await student.post('/api/tests/practice').send({ subjectId: 1, chapterIds: [2], count: 10 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Sunt disponibile doar 3 întrebări');
  });

  test('T-T3 capitol din altă materie / count invalid → 400', async () => {
    expect((await student.post('/api/tests/practice').send({ subjectId: 1, chapterIds: [5], count: 1 })).status).toBe(400);
    expect((await student.post('/api/tests/practice').send({ subjectId: 1, count: 0 })).status).toBe(400);
    expect((await student.post('/api/tests/practice').send({ subjectId: 999, count: 1 })).status).toBe(404);
  });

  test('T-T4 variantă care nu aparține întrebării → 400 și nimic salvat', async () => {
    const [q1, q2] = attempt.questions;
    const res = await student.post(`/api/attempts/${attempt.id}/submit`)
      .send({ answers: [{ questionId: q1.id, optionId: q2.options[0].id }] });
    expect(res.status).toBe(400);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM attempt_answers WHERE attempt_id = $1', [attempt.id]);
    expect(rows[0].n).toBe(0);
  });

  test('T-T5 alt student nu poate vedea sau trimite rezolvarea → 404', async () => {
    expect((await other.get(`/api/attempts/${attempt.id}`)).status).toBe(404);
    expect((await other.post(`/api/attempts/${attempt.id}/submit`).send({ answers: [] })).status).toBe(404);
  });

  test('T-T6 trimitere → scorul calculat pe server = răspunsuri corecte, cu feedback', async () => {
    // răspundem corect la primele 7 întrebări, greșit la a 8-a și a 9-a, lăsăm a 10-a fără răspuns
    const { rows } = await pool.query(
      'SELECT question_id, id FROM answer_options WHERE question_id = ANY($1::int[]) AND is_correct', [attempt.questions.map((q) => q.id)]);
    const correctOf = new Map(rows.map((r) => [r.question_id, r.id]));
    const answers = attempt.questions.slice(0, 9).map((q, i) => ({
      questionId: q.id,
      optionId: i < 7 ? correctOf.get(q.id) : q.options.find((o) => o.id !== correctOf.get(q.id)).id,
    }));
    const res = await student.post(`/api/attempts/${attempt.id}/submit`).send({ answers });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ correct: 7, total: 10, percent: 70 });
    expect(res.body.questions.every((q) => 'correctOptionId' in q && 'explanation' in q)).toBe(true);
    const unanswered = res.body.questions.find((q) => q.id === attempt.questions[9].id);
    expect(unanswered).toMatchObject({ selectedOptionId: null, isCorrect: false });
  });

  test('T-T7 a doua trimitere → 409, scorul inițial rămâne', async () => {
    const res = await student.post(`/api/attempts/${attempt.id}/submit`).send({ answers: [] });
    expect(res.status).toBe(409);
    const { rows } = await pool.query('SELECT correct_count FROM attempts WHERE id = $1', [attempt.id]);
    expect(rows[0].correct_count).toBe(7);
  });

  test('T-T8 rezolvarea apare în istoric și în progres (persistență)', async () => {
    const history = await student.get('/api/me/attempts?subject=1');
    expect(history.body[0]).toMatchObject({ id: attempt.id, percent: 70 });
    const progress = await student.get('/api/me/progress?subject=1');
    expect(progress.body.timeline.at(-1)).toMatchObject({ attemptId: attempt.id, percent: 70 });
    expect(progress.body.chapters.length).toBeGreaterThan(0);
  });
});

describe('UC-03 Progres (date pentru grafice)', () => {
  test('T-P1 procentele pe capitol corespund calculului manual din baza de date', async () => {
    const res = await student.get('/api/me/progress?subject=1');
    const { rows } = await pool.query(
      `SELECT q.chapter_id, COUNT(*) FILTER (WHERE aa.is_correct)::int AS ok, COUNT(*)::int AS n
         FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id JOIN questions q ON q.id = aa.question_id
        WHERE a.student_id = (SELECT id FROM users WHERE email = 'student@studyhub.test') GROUP BY q.chapter_id`);
    for (const r of rows) {
      const ch = res.body.chapters.find((c) => c.chapterId === r.chapter_id);
      expect(ch.percent).toBe(Math.round((100 * r.ok) / r.n));
      expect(ch.weak).toBe(ch.percent < 60);
    }
  });

  test('T-P2 student fără teste → listă goală, nu eroare', async () => {
    const res = await other.get('/api/me/progress?subject=1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ timeline: [], chapters: [] });
  });

  test('T-P3 materie lipsă din query → 400', async () => {
    expect((await student.get('/api/me/progress')).status).toBe(400);
  });
});
