const { pool, resetDb, login, fixture } = require('./helpers');

let teacher;
let student;

beforeAll(async () => {
  await resetDb();
  teacher = await login('profesor@studyhub.test');
  student = await login('student@studyhub.test');
});
afterAll(() => pool.end());

describe('UC-04 Import/export CSV', () => {
  test('T-C1 20 de rânduri (2 invalide, 1 duplicat) → 17 importate, raport cu numărul rândului', async () => {
    const res = await teacher.post('/api/subjects/1/questions/import').attach('file', fixture('intrebari-valide-si-invalide.csv'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ imported: 17, skipped: 1, rejected: 2, createdChapters: ['Normalizare'] });
    expect(res.body.errors).toEqual([
      { row: 7, reason: 'Variantă corectă invalidă (correct = 9, există 4 variante)' },
      { row: 15, reason: 'Dificultate invalidă (permise: easy, medium, hard)' },
    ]);
    expect(res.body.skippedRows).toEqual([{ row: 12, reason: 'Duplicat (întrebarea există deja în capitol)' }]);
  });

  test('T-C2 câmp cu virgule și ghilimele este interpretat corect', async () => {
    const { rowCount } = await pool.query(`SELECT 1 FROM questions WHERE text = 'Ce face SELECT, FROM și "WHERE"?'`);
    expect(rowCount).toBe(1);
  });

  test('T-C3 reimportul aceluiași fișier nu creează duplicate', async () => {
    const before = await pool.query('SELECT COUNT(*)::int AS n FROM questions');
    const res = await teacher.post('/api/subjects/1/questions/import').attach('file', fixture('intrebari-valide-si-invalide.csv'));
    expect(res.body).toMatchObject({ imported: 0, skipped: 18, rejected: 2 });
    const after = await pool.query('SELECT COUNT(*)::int AS n FROM questions');
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  test('T-C4 importul este înregistrat în jurnal', async () => {
    const { rows } = await pool.query('SELECT imported, skipped, rejected FROM import_logs ORDER BY id');
    expect(rows).toEqual([{ imported: 17, skipped: 1, rejected: 2 }, { imported: 0, skipped: 18, rejected: 2 }]);
  });

  test('T-C5 antet greșit → 400 cu coloanele așteptate', async () => {
    const res = await teacher.post('/api/subjects/1/questions/import').attach('file', fixture('antet-gresit.csv'));
    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.message).join(' ')).toMatch(/Coloane lipsă: chapter, text/);
  });

  test('T-C6 ghilimele neînchise → 400, nu 500', async () => {
    const res = await teacher.post('/api/subjects/1/questions/import').attach('file', fixture('ghilimele-neinchise.csv'));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Fișierul CSV nu poate fi citit');
  });

  test('T-C7 fișier fără extensia .csv, lipsă sau peste 2 MB → 400 / 413', async () => {
    expect((await teacher.post('/api/subjects/1/questions/import').attach('file', Buffer.from('a,b'), 'date.txt')).status).toBe(400);
    expect((await teacher.post('/api/subjects/1/questions/import')).status).toBe(400);
    const big = Buffer.alloc(2 * 1024 * 1024 + 10, 'a');
    expect((await teacher.post('/api/subjects/1/questions/import').attach('file', big, 'mare.csv')).status).toBe(413);
  });

  test('T-C8 student nu poate importa sau exporta → 403', async () => {
    expect((await student.post('/api/subjects/1/questions/import').attach('file', fixture('antet-gresit.csv'))).status).toBe(403);
    expect((await student.get('/api/subjects/1/questions/export')).status).toBe(403);
  });

  test('T-C9 exportul se reimportă fără erori într-o materie nouă (round-trip)', async () => {
    const exp = await teacher.get('/api/subjects/1/questions/export');
    expect(exp.status).toBe(200);
    expect(exp.headers['content-type']).toMatch(/text\/csv/);
    expect(exp.headers['content-disposition']).toMatch(/attachment/);
    const active = await pool.query('SELECT COUNT(*)::int AS n FROM questions q JOIN chapters c ON c.id = q.chapter_id WHERE c.subject_id = 1 AND q.is_active');

    const s = await pool.query(`INSERT INTO subjects (name) VALUES ('Copie') RETURNING id`);
    await pool.query('INSERT INTO subject_teachers VALUES ($1, (SELECT id FROM users WHERE role = $2))', [s.rows[0].id, 'teacher']);
    const res = await teacher.post(`/api/subjects/${s.rows[0].id}/questions/import`).attach('file', Buffer.from(exp.text), 'export.csv');
    expect(res.body).toMatchObject({ imported: active.rows[0].n, skipped: 0, rejected: 0 });
  });

  test('T-C10 CSV injection: celulele de tip formulă sunt neutralizate la export', async () => {
    await teacher.post('/api/subjects/1/questions').send({
      chapterId: 1, text: '=HYPERLINK("http://rau.example")', difficulty: 'easy',
      options: [{ text: '+1', isCorrect: true }, { text: 'b', isCorrect: false }],
    });
    const exp = await teacher.get('/api/subjects/1/questions/export');
    expect(exp.text).toContain(`"'=HYPERLINK(""http://rau.example"")"`);
    expect(exp.text).toContain(`"'+1"`);
  });
});
