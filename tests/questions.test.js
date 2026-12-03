const { pool, resetDb, login } = require('./helpers');

let teacher;
let student;
const valid = {
  chapterId: 2,
  text: 'Ce returnează un RIGHT JOIN?',
  difficulty: 'medium',
  explanation: 'Simetric cu LEFT JOIN.',
  options: [
    { text: 'Toate rândurile din tabelul drept', isCorrect: true },
    { text: 'Doar potrivirile', isCorrect: false },
  ],
};

beforeAll(async () => {
  await resetDb();
  teacher = await login('profesor@studyhub.test');
  student = await login('student@studyhub.test');
});
afterAll(() => pool.end());

describe('UC-01 Creare și gestionare întrebări', () => {
  let createdId;

  test('T-Q1 profesor creează întrebare validă → 201 și apare în bancă', async () => {
    const res = await teacher.post('/api/subjects/1/questions').send(valid);
    expect(res.status).toBe(201);
    expect(res.body.options.filter((o) => o.isCorrect)).toHaveLength(1);
    createdId = res.body.id;
    const list = await teacher.get('/api/subjects/1/questions?chapter=2');
    expect(list.body.items.map((q) => q.id)).toContain(createdId);
  });

  test('T-Q2 fără variantă corectă → 400 și nimic salvat', async () => {
    const before = await pool.query('SELECT COUNT(*)::int AS n FROM questions');
    const res = await teacher.post('/api/subjects/1/questions')
      .send({ ...valid, text: 'Altă întrebare fără răspuns corect', options: valid.options.map((o) => ({ ...o, isCorrect: false })) });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'options' })]));
    const after = await pool.query('SELECT COUNT(*)::int AS n FROM questions');
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  test('T-Q3 text și dificultate invalide → 400 cu mai multe erori', async () => {
    const res = await teacher.post('/api/subjects/1/questions').send({ ...valid, text: 'abc', difficulty: 'foarte greu' });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.field)).toEqual(expect.arrayContaining(['text', 'difficulty']));
  });

  test('T-Q4 duplicat în același capitol → 409', async () => {
    const res = await teacher.post('/api/subjects/1/questions').send({ ...valid, text: '  ce RETURNEAZĂ un right join?  ' });
    expect(res.status).toBe(409);
  });

  test('T-Q5 capitol din altă materie → 400', async () => {
    const res = await teacher.post('/api/subjects/2/questions').send({ ...valid, text: 'Întrebare pe capitol greșit' });
    expect(res.status).toBe(400);
  });

  test('T-Q6 text cu <script> se salvează ca text, nu ca HTML', async () => {
    const res = await teacher.post('/api/subjects/1/questions').send({ ...valid, text: '<script>alert(1)</script> ce afișează?' });
    expect(res.status).toBe(201);
    expect(res.body.text).toBe('<script>alert(1)</script> ce afișează?');
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['content-security-policy']).toMatch(/default-src 'self'/);
  });

  test('T-Q7 actualizare → modificările se văd', async () => {
    const res = await teacher.put(`/api/questions/${createdId}`).send({ ...valid, difficulty: 'hard' });
    expect(res.status).toBe(200);
    expect(res.body.difficulty).toBe('hard');
  });

  test('T-Q8 filtrare după dificultate și paginare', async () => {
    const res = await teacher.get('/api/subjects/1/questions?difficulty=easy&pageSize=2&page=1');
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeLessThanOrEqual(2);
    expect(res.body.items.every((q) => q.difficulty === 'easy')).toBe(true);
    expect(res.body.total).toBeGreaterThan(2);
  });

  test('T-Q9 ștergere logică → dispare din listă, rămâne în baza de date', async () => {
    expect((await teacher.delete(`/api/questions/${createdId}`)).status).toBe(204);
    expect((await teacher.get(`/api/questions/${createdId}`)).status).toBe(404);
    const { rows } = await pool.query('SELECT is_active FROM questions WHERE id = $1', [createdId]);
    expect(rows[0].is_active).toBe(false);
  });

  test('T-Q10 student nu poate crea întrebări → 403', async () => {
    const res = await student.post('/api/subjects/1/questions').send({ ...valid, text: 'Întrebare scrisă de student' });
    expect(res.status).toBe(403);
  });

  test('T-Q11 profesor neasociat materiei → 403', async () => {
    await pool.query(`INSERT INTO subjects (name) VALUES ('Materie fără profesor')`);
    const res = await teacher.get('/api/subjects/3/questions');
    expect(res.status).toBe(403);
  });

  test('T-Q12 ID invalid în URL → 404, nu 500', async () => {
    expect((await teacher.get('/api/questions/abc')).status).toBe(404);
    expect((await teacher.get('/api/questions/999999')).status).toBe(404);
  });
});
