const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../src/app');
const { pool, withTransaction } = require('../src/db/pool');
const { seed, DEMO_PASSWORD } = require('../src/db/seed');

const schema = fs.readFileSync(path.join(__dirname, '..', 'src', 'db', 'schema.sql'), 'utf8');

// Fiecare fișier de test pornește de la o bază curată cu datele de demonstrație.
async function resetDb() {
  await pool.query(schema);
  return withTransaction((client) => seed(client, { bcryptCost: 4 }));
}

async function login(email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: DEMO_PASSWORD });
  if (res.status !== 200) throw new Error(`Login eșuat pentru ${email}: ${res.status}`);
  return agent;
}

const fixture = (name) => path.join(__dirname, 'fixtures', name);

module.exports = { app, pool, resetDb, login, fixture, request };
