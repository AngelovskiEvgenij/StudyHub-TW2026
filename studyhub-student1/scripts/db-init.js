// Recreează schema și încarcă datele de demonstrație. ATENȚIE: șterge datele existente.
const fs = require('fs');
const path = require('path');
const { pool, withTransaction } = require('../src/db/pool');
const { seed, DEMO_PASSWORD, USERS } = require('../src/db/seed');

(async () => {
  try {
    const schema = fs.readFileSync(path.join(__dirname, '..', 'src', 'db', 'schema.sql'), 'utf8');
    await pool.query(schema);
    const withData = !process.argv.includes('--empty');
    if (withData) await withTransaction((client) => seed(client));
    console.log('Schema creată.');
    if (withData) {
      console.log(`Conturi de demonstrație (parola: ${DEMO_PASSWORD}):`);
      USERS.forEach((u) => console.log(`  ${u.role.padEnd(8)} ${u.email}`));
    }
  } catch (err) {
    console.error('Inițializarea bazei de date a eșuat:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
