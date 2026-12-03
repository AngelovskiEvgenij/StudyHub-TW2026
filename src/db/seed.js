// Date de demonstrație: conturi TEMPORARE, doar pentru rulare locală. Nu folosiți aceste parole în altă parte.
const bcrypt = require('bcrypt');
const textHash = require('../utils/textHash');

const DEMO_PASSWORD = 'Demo12345';

const USERS = [
  { email: 'admin@studyhub.test', name: 'Admin Demo', role: 'admin' },
  { email: 'profesor@studyhub.test', name: 'Profesor Demo', role: 'teacher' },
  { email: 'student@studyhub.test', name: 'Student Demo', role: 'student' },
  { email: 'student2@studyhub.test', name: 'Student Doi', role: 'student' },
];

const SUBJECTS = [
  {
    name: 'Baze de date',
    description: 'Modelare relațională, SQL și tranzacții',
    chapters: {
      'Modelare': [
        ['Ce identifică în mod unic un rând dintr-un tabel?', 'easy', ['Cheia primară', 'Cheia străină', 'Un index oarecare', 'Numele coloanei'], 1, 'Cheia primară are valori unice și nenule.'],
        ['Ce exprimă o cheie străină?', 'easy', ['O legătură către cheia altui tabel', 'O coloană criptată', 'O valoare implicită', 'O coloană calculată'], 1, 'Cheia străină asigură integritatea referențială.'],
        ['Ce relație modelează un tabel de legătură?', 'medium', ['1:1', '1:N', 'M:N', 'Nicio relație'], 3, 'Relațiile M:N se descompun prin tabele de legătură.'],
      ],
      'SQL – JOIN-uri': [
        ['Ce returnează un INNER JOIN?', 'medium', ['Toate rândurile din ambele tabele', 'Doar rândurile cu potrivire în ambele tabele', 'Doar rândurile din tabelul stâng', 'Produsul cartezian'], 2, 'INNER JOIN păstrează doar rândurile care se potrivesc.'],
        ['Ce returnează un LEFT JOIN pentru rândurile fără potrivire în dreapta?', 'medium', ['Le elimină', 'Le păstrează cu NULL în coloanele din dreapta', 'Generează o eroare', 'Le duplică'], 2, 'LEFT JOIN păstrează toate rândurile din tabelul stâng.'],
        ['Ce produce un CROSS JOIN?', 'hard', ['Intersecția', 'Produsul cartezian', 'Diferența', 'Reuniunea'], 2, 'Fiecare rând se combină cu fiecare rând.'],
      ],
      'Agregare': [
        ['Ce face GROUP BY?', 'medium', ['Sortează rândurile', 'Grupează rândurile cu aceleași valori', 'Elimină coloanele', 'Creează un index'], 2, 'GROUP BY formează grupuri pentru funcțiile de agregare.'],
        ['Ce clauză filtrează grupurile după agregare?', 'medium', ['WHERE', 'HAVING', 'ORDER BY', 'LIMIT'], 2, 'HAVING se aplică după GROUP BY.'],
        ['Ce returnează COUNT(*)?', 'easy', ['Numărul de rânduri', 'Suma valorilor', 'Media', 'Valoarea maximă'], 1, 'COUNT(*) numără toate rândurile.'],
      ],
      'Tranzacții': [
        ['Ce înseamnă atomicitatea (A din ACID)?', 'medium', ['Toate operațiile reușesc sau niciuna', 'Datele sunt criptate', 'Tranzacțiile rulează în paralel', 'Datele sunt comprimate'], 1, 'O tranzacție este indivizibilă.'],
        ['Ce comandă anulează o tranzacție?', 'easy', ['COMMIT', 'ROLLBACK', 'SAVE', 'UNDO'], 2, 'ROLLBACK anulează modificările necomise.'],
        ['Ce permite un SAVEPOINT?', 'hard', ['Revenirea parțială în cadrul unei tranzacții', 'Salvarea bazei pe disc', 'Crearea unui backup', 'Blocarea unui tabel'], 1, 'Se poate reveni la un punct intermediar fără a anula toată tranzacția.'],
      ],
    },
  },
  {
    name: 'Tehnologii Web',
    description: 'HTML, CSS, HTTP și JavaScript',
    chapters: {
      'HTTP': [
        ['Ce cod HTTP indică o resursă creată?', 'easy', ['200', '201', '204', '404'], 2, '201 Created.'],
        ['Ce cod HTTP indică lipsa autentificării?', 'medium', ['401', '403', '404', '500'], 1, '401 = neautentificat, 403 = fără drepturi.'],
      ],
      'HTML și accesibilitate': [
        ['Ce element asociază un text unui câmp de formular?', 'easy', ['<span>', '<label>', '<div>', '<legend>'], 2, '<label for="..."> este citit de cititoarele de ecran.'],
      ],
    },
  },
];

async function seed(client, { bcryptCost = 10, withAttempts = true } = {}) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, bcryptCost);
  const ids = {};
  for (const u of USERS) {
    const { rows } = await client.query(
      'INSERT INTO users (email, full_name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id',
      [u.email, u.name, hash, u.role]);
    ids[u.role === 'student' && ids.student ? 'student2' : u.role] = rows[0].id;
  }

  const subjectIds = [];
  for (const s of SUBJECTS) {
    const { rows } = await client.query('INSERT INTO subjects (name, description) VALUES ($1, $2) RETURNING id', [s.name, s.description]);
    const subjectId = rows[0].id;
    subjectIds.push(subjectId);
    await client.query('INSERT INTO subject_teachers (subject_id, user_id) VALUES ($1, $2)', [subjectId, ids.teacher]);
    let pos = 0;
    for (const [chapterName, questions] of Object.entries(s.chapters)) {
      const ch = await client.query('INSERT INTO chapters (subject_id, name, position) VALUES ($1, $2, $3) RETURNING id', [subjectId, chapterName, ++pos]);
      for (const [text, difficulty, options, correct, explanation] of questions) {
        const q = await client.query(
          `INSERT INTO questions (chapter_id, author_id, text, difficulty, explanation, text_hash)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [ch.rows[0].id, ids.teacher, text, difficulty, explanation, textHash(text)]);
        for (let i = 0; i < options.length; i++) {
          await client.query('INSERT INTO answer_options (question_id, text, is_correct, position) VALUES ($1, $2, $3, $4)',
            [q.rows[0].id, options[i], i + 1 === correct, i + 1]);
        }
      }
    }
  }

  if (withAttempts) await seedAttempts(client, ids.student, subjectIds[0]);
  return { ids, subjectIds };
}

// Trei rezolvări istorice (scor crescător), ca graficul de progres să aibă date la prima rulare.
async function seedAttempts(client, studentId, subjectId) {
  const { rows: qs } = await client.query(
    `SELECT q.id, array_agg(o.id ORDER BY o.position) AS options,
            (array_agg(o.id) FILTER (WHERE o.is_correct))[1] AS correct
       FROM questions q JOIN chapters c ON c.id = q.chapter_id JOIN answer_options o ON o.question_id = q.id
      WHERE c.subject_id = $1 GROUP BY q.id, c.position ORDER BY c.position, q.id`, [subjectId]);
  // Indicii întrebărilor greșite la fiecare rezolvare: 40% → 60% → 80%; JOIN-urile rămân capitolul slab.
  const plan = [{ daysAgo: 14, wrong: [0, 1, 3, 4, 5, 6] }, { daysAgo: 7, wrong: [0, 3, 4, 5] }, { daysAgo: 2, wrong: [4, 5] }];
  for (const p of plan) {
    const t = await client.query(
      `INSERT INTO tests (subject_id, created_by, title, type, created_at)
       VALUES ($1, $2, 'Exersare – Baze de date', 'practice', NOW() - $3 * INTERVAL '1 day') RETURNING id`,
      [subjectId, studentId, p.daysAgo]);
    let correct = 0;
    const picked = qs.slice(0, 10);
    const a = await client.query(
      `INSERT INTO attempts (test_id, student_id, total_count, started_at)
       VALUES ($1, $2, $3, NOW() - $4 * INTERVAL '1 day') RETURNING id`, [t.rows[0].id, studentId, picked.length, p.daysAgo]);
    for (let i = 0; i < picked.length; i++) {
      const q = picked[i];
      await client.query('INSERT INTO test_questions (test_id, question_id, position) VALUES ($1, $2, $3)', [t.rows[0].id, q.id, i + 1]);
      const ok = !p.wrong.includes(i);
      const chosen = ok ? q.correct : q.options.find((o) => o !== q.correct);
      if (ok) correct++;
      await client.query('INSERT INTO attempt_answers (attempt_id, question_id, selected_option_id, is_correct) VALUES ($1, $2, $3, $4)',
        [a.rows[0].id, q.id, chosen, ok]);
    }
    await client.query(`UPDATE attempts SET correct_count = $1, finished_at = started_at + INTERVAL '10 minutes' WHERE id = $2`, [correct, a.rows[0].id]);
  }
}

module.exports = { seed, DEMO_PASSWORD, USERS };
