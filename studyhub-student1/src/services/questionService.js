const db = require('../db/pool');
const HttpError = require('../utils/httpError');
const textHash = require('../utils/textHash');
const { assertCanManageSubject } = require('./accessService');

const DIFFICULTIES = ['easy', 'medium', 'hard'];
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;

// Validează o întrebare (folosit atât de API, cât și de importul CSV). Returnează { value, errors }.
function checkQuestion(input) {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });

  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (text.length < 5 || text.length > 1000) add('text', 'Textul trebuie să aibă între 5 și 1000 de caractere');

  if (!DIFFICULTIES.includes(input.difficulty)) add('difficulty', `Dificultate invalidă (permise: ${DIFFICULTIES.join(', ')})`);

  let explanation = null;
  if (input.explanation !== undefined && input.explanation !== null && input.explanation !== '') {
    if (typeof input.explanation !== 'string' || input.explanation.trim().length > 1000) {
      add('explanation', 'Explicația poate avea cel mult 1000 de caractere');
    } else explanation = input.explanation.trim() || null;
  }

  const options = Array.isArray(input.options) ? input.options : null;
  if (!options || options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
    add('options', `Întrebarea trebuie să aibă între ${MIN_OPTIONS} și ${MAX_OPTIONS} variante`);
  } else {
    const cleaned = options.map((o) => ({
      text: o && typeof o.text === 'string' ? o.text.trim() : '',
      isCorrect: Boolean(o && o.isCorrect === true),
    }));
    if (cleaned.some((o) => o.text.length < 1 || o.text.length > 300)) add('options', 'Fiecare variantă trebuie să aibă între 1 și 300 de caractere');
    const correct = cleaned.filter((o) => o.isCorrect).length;
    if (correct !== 1) add('options', 'Exact o variantă trebuie să fie corectă');
    const unique = new Set(cleaned.map((o) => o.text.toLowerCase()));
    if (unique.size !== cleaned.length) add('options', 'Variantele nu pot fi identice');
    if (!errors.length) return { value: { text, difficulty: input.difficulty, explanation, options: cleaned }, errors };
  }
  return { value: null, errors };
}

async function getChapterInSubject(client, chapterId, subjectId) {
  const { rows } = await client.query('SELECT id FROM chapters WHERE id = $1 AND subject_id = $2', [chapterId, subjectId]);
  if (!rows[0]) throw new HttpError(400, 'Date invalide', [{ field: 'chapterId', message: 'Capitolul nu aparține materiei' }]);
}

// Inserează întrebarea și variantele; returnează null dacă este duplicat.
async function insertQuestion(client, { chapterId, authorId, question }) {
  const hash = textHash(question.text);
  const { rows } = await client.query(
    `INSERT INTO questions (chapter_id, author_id, text, difficulty, explanation, text_hash)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (chapter_id, text_hash) WHERE is_active DO NOTHING
     RETURNING id`,
    [chapterId, authorId, question.text, question.difficulty, question.explanation, hash]);
  if (!rows[0]) return null;
  const id = rows[0].id;
  await insertOptions(client, id, question.options);
  return id;
}

async function insertOptions(client, questionId, options) {
  for (let i = 0; i < options.length; i++) {
    await client.query(
      'INSERT INTO answer_options (question_id, text, is_correct, position) VALUES ($1, $2, $3, $4)',
      [questionId, options[i].text, options[i].isCorrect, i + 1]);
  }
}

async function create(user, subjectId, body) {
  await assertCanManageSubject(user, subjectId);
  const chapterId = Number(body.chapterId);
  const { value, errors } = checkQuestion(body);
  if (!Number.isInteger(chapterId) || chapterId < 1) errors.unshift({ field: 'chapterId', message: 'Capitolul este obligatoriu' });
  if (errors.length) throw new HttpError(400, 'Date invalide', errors);

  return db.withTransaction(async (client) => {
    await getChapterInSubject(client, chapterId, subjectId);
    const id = await insertQuestion(client, { chapterId, authorId: user.id, question: value });
    if (!id) throw new HttpError(409, 'Există deja o întrebare cu același text în acest capitol');
    return id;
  });
}

// Întrebarea completă (cu răspunsul corect) – doar pentru profesor/admin.
async function getById(id) {
  const { rows } = await db.query(
    `SELECT q.id, q.text, q.difficulty, q.explanation, q.author_id AS "authorId",
            q.chapter_id AS "chapterId", c.name AS "chapterName", c.subject_id AS "subjectId",
            q.created_at AS "createdAt", q.updated_at AS "updatedAt"
       FROM questions q JOIN chapters c ON c.id = q.chapter_id
      WHERE q.id = $1 AND q.is_active`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Întrebarea nu există');
  const opts = await db.query(
    'SELECT id, text, is_correct AS "isCorrect" FROM answer_options WHERE question_id = $1 ORDER BY position', [id]);
  return { ...rows[0], options: opts.rows };
}

async function getForManagement(user, id) {
  const q = await getById(id);
  await assertCanManageSubject(user, q.subjectId);
  return q;
}

// Profesorul modifică doar întrebările proprii; adminul pe toate.
async function assertCanEdit(user, q) {
  await assertCanManageSubject(user, q.subjectId);
  if (user.role !== 'admin' && q.authorId !== user.id) throw new HttpError(403, 'Puteți modifica doar întrebările proprii');
}

// Actualizarea păstrează istoricul: întrebarea veche se dezactivează și se creează o versiune nouă
// doar dacă a fost deja folosită în teste; altfel se modifică pe loc.
async function update(user, id, body) {
  const current = await getById(id);
  await assertCanEdit(user, current);
  const chapterId = body.chapterId === undefined ? current.chapterId : Number(body.chapterId);
  const { value, errors } = checkQuestion(body);
  if (!Number.isInteger(chapterId) || chapterId < 1) errors.unshift({ field: 'chapterId', message: 'Capitol invalid' });
  if (errors.length) throw new HttpError(400, 'Date invalide', errors);

  return db.withTransaction(async (client) => {
    await getChapterInSubject(client, chapterId, current.subjectId);
    const used = await client.query('SELECT 1 FROM test_questions WHERE question_id = $1 LIMIT 1', [id]);
    if (used.rowCount) {
      await client.query('UPDATE questions SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
      const newId = await insertQuestion(client, { chapterId, authorId: current.authorId, question: value });
      if (!newId) throw new HttpError(409, 'Există deja o întrebare cu același text în acest capitol');
      return newId;
    }
    try {
      await client.query(
        `UPDATE questions SET chapter_id = $1, text = $2, difficulty = $3, explanation = $4,
                text_hash = $5, updated_at = NOW() WHERE id = $6`,
        [chapterId, value.text, value.difficulty, value.explanation, textHash(value.text), id]);
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Există deja o întrebare cu același text în acest capitol');
      throw err;
    }
    await client.query('DELETE FROM answer_options WHERE question_id = $1', [id]);
    await insertOptions(client, id, value.options);
    return id;
  });
}

// Ștergere logică: rezultatele istorice rămân valabile.
async function remove(user, id) {
  const current = await getById(id);
  await assertCanEdit(user, current);
  await db.query('UPDATE questions SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
}

async function list(user, subjectId, query) {
  await assertCanManageSubject(user, subjectId);
  const params = [subjectId];
  const where = ['c.subject_id = $1', 'q.is_active'];
  if (query.chapter) {
    const ch = Number(query.chapter);
    if (!Number.isInteger(ch) || ch < 1) throw new HttpError(400, 'Date invalide', [{ field: 'chapter', message: 'Capitol invalid' }]);
    params.push(ch); where.push(`q.chapter_id = $${params.length}`);
  }
  if (query.difficulty) {
    if (!DIFFICULTIES.includes(query.difficulty)) throw new HttpError(400, 'Date invalide', [{ field: 'difficulty', message: 'Dificultate invalidă' }]);
    params.push(query.difficulty); where.push(`q.difficulty = $${params.length}`);
  }
  if (query.search) {
    params.push(`%${String(query.search).slice(0, 100)}%`); where.push(`q.text ILIKE $${params.length}`);
  }
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.pageSize, 10) || 20));

  const whereSql = where.join(' AND ');
  const total = await db.query(`SELECT COUNT(*)::int AS n FROM questions q JOIN chapters c ON c.id = q.chapter_id WHERE ${whereSql}`, params);
  const items = await db.query(
    `SELECT q.id, q.text, q.difficulty, q.chapter_id AS "chapterId", c.name AS "chapterName", q.author_id AS "authorId"
       FROM questions q JOIN chapters c ON c.id = q.chapter_id
      WHERE ${whereSql}
      ORDER BY c.position, q.id
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
  return { items: items.rows, page, pageSize, total: total.rows[0].n };
}

module.exports = { checkQuestion, insertQuestion, create, getForManagement, update, remove, list, DIFFICULTIES, MAX_OPTIONS };
