const { app, pool, resetDb, login, request } = require('./helpers');

beforeAll(resetDb);
afterAll(() => pool.end());

describe('Autentificare și roluri', () => {
  test('T-A1 înregistrare validă → 201, rol student, parola stocată ca hash bcrypt', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ email: 'Nou@Studyhub.test', fullName: 'Student Nou', password: 'Parola123' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: 'nou@studyhub.test', role: 'student' });
    expect(res.body.user.password_hash).toBeUndefined();
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE email = $1', ['nou@studyhub.test']);
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
    expect(rows[0].password_hash).not.toContain('Parola123');
  });

  test('T-A2 înregistrare cu email existent → 409', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ email: 'student@studyhub.test', fullName: 'Altcineva', password: 'Parola123' });
    expect(res.status).toBe(409);
  });

  test('T-A3 înregistrare cu date invalide → 400 cu erori pe câmp', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'nu-e-email', fullName: '', password: 'scurt' });
    expect(res.status).toBe(400);
    const fields = res.body.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'fullName', 'password']));
  });

  test('T-A4 login cu parolă greșită → 401, mesaj generic', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'student@studyhub.test', password: 'Gresita123' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Email sau parolă incorecte');
  });

  test('T-A5 login valid → cookie HttpOnly, /me returnează utilizatorul', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email: 'student@studyhub.test', password: 'Demo12345' });
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
    expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Lax/i);
    const me = await agent.get('/api/auth/me');
    expect(me.body.user.role).toBe('student');
  });

  test('T-A6 fără sesiune → 401 pe rute protejate', async () => {
    const res = await request(app).get('/api/subjects');
    expect(res.status).toBe(401);
  });

  test('T-A7 logout distruge sesiunea', async () => {
    const agent = await login('student@studyhub.test');
    expect((await agent.post('/api/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  test('T-A8 student pe rută de profesor/admin → 403', async () => {
    const agent = await login('student@studyhub.test');
    expect((await agent.get('/api/subjects/1/questions')).status).toBe(403);
    expect((await agent.get('/api/admin/users')).status).toBe(403);
  });

  test('T-A9 cerere POST de pe altă origine → 403 (protecție CSRF)', async () => {
    const agent = await login('profesor@studyhub.test');
    const res = await agent.post('/api/subjects/1/chapters').set('Origin', 'https://site-rau.example').send({ name: 'X' });
    expect(res.status).toBe(403);
  });

  test('T-A10 JSON malformat → 400, nu 500', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('JSON invalid');
  });

  test('T-A12 local (fără HTTPS) nu se cere upgrade la HTTPS – altfel Safari nu încarcă CSS/JS', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).not.toMatch(/upgrade-insecure-requests/);
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  test('T-A11 cont dezactivat → nu se poate autentifica', async () => {
    await pool.query(`UPDATE users SET is_active = FALSE WHERE email = 'student2@studyhub.test'`);
    const res = await request(app).post('/api/auth/login').send({ email: 'student2@studyhub.test', password: 'Demo12345' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Cont dezactivat');
  });
});
