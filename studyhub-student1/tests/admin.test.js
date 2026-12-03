const { pool, resetDb, login } = require('./helpers');

let admin;

beforeAll(async () => {
  await resetDb();
  admin = await login('admin@studyhub.test');
});
afterAll(() => pool.end());

describe('UC-05 Administrare (endpoint-uri backend)', () => {
  test('T-D1 listare utilizatori cu căutare', async () => {
    const res = await admin.get('/api/admin/users?search=student');
    expect(res.status).toBe(200);
    expect(res.body.items.every((u) => u.email.includes('student'))).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/password/);
  });

  test('T-D2 schimbare rol student → profesor', async () => {
    const res = await admin.put('/api/admin/users/4').send({ role: 'teacher' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('teacher');
  });

  test('T-D3 adminul nu se poate dezactiva singur → 409', async () => {
    const res = await admin.put('/api/admin/users/1').send({ isActive: false });
    expect(res.status).toBe(409);
  });

  test('T-D4 cont dezactivat în timpul sesiunii → următoarea cerere primește 401', async () => {
    const student = await login('student@studyhub.test');
    expect((await student.get('/api/subjects')).status).toBe(200);
    await admin.put('/api/admin/users/3').send({ isActive: false });
    expect((await student.get('/api/subjects')).status).toBe(401);
  });

  test('T-D5 CRUD materie: creare, nume duplicat (409), dezactivare', async () => {
    const created = await admin.post('/api/subjects').send({ name: 'Rețele', description: 'TCP/IP' });
    expect(created.status).toBe(201);
    expect((await admin.post('/api/subjects').send({ name: 'Rețele' })).status).toBe(409);
    expect((await admin.delete(`/api/subjects/${created.body.id}`)).status).toBe(204);
    const list = await admin.get('/api/subjects');
    expect(list.body.map((s) => s.name)).not.toContain('Rețele');
  });

  test('T-D6 endpoint inexistent → 404 JSON', async () => {
    const res = await admin.get('/api/nu-exista');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Endpoint inexistent');
  });
});

describe('Endpoint-uri folosite de panoul de administrare', () => {
  test('T-D7 filtrare utilizatori după rol', async () => {
    const res = await admin.get('/api/admin/users?role=teacher');
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((u) => u.role === 'teacher')).toBe(true);
    expect((await admin.get('/api/admin/users?role=rege')).status).toBe(400);
  });

  test('T-D8 profesorii asociați unei materii: citire și modificare', async () => {
    const before = await admin.get('/api/subjects/2/teachers');
    expect(before.body.map((t) => t.email)).toContain('profesor@studyhub.test');
    expect((await admin.put('/api/subjects/2/teachers').send({ teacherIds: [] })).status).toBe(200);
    expect((await admin.get('/api/subjects/2/teachers')).body).toEqual([]);
  });
});
