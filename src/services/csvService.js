const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');
const db = require('../db/pool');
const HttpError = require('../utils/httpError');
const { assertCanManageSubject } = require('./accessService');
const { checkQuestion, insertQuestion, MAX_OPTIONS } = require('./questionService');

const OPTION_COLUMNS = Array.from({ length: MAX_OPTIONS }, (_, i) => `option_${i + 1}`);
const REQUIRED = ['chapter', 'text', 'difficulty', 'option_1', 'option_2', 'correct'];
const ALLOWED = ['chapter', 'text', 'difficulty', ...OPTION_COLUMNS, 'correct', 'explanation'];
const EXPORT_HEADER = ALLOWED;
const MAX_ROWS = 2000;

// Protecție „CSV injection”: celulele care încep cu = + - @ sunt prefixate cu ' la export
// (ca Excel să nu le execute ca formule) și prefixul este eliminat la import.
const FORMULA = /^[=+\-@\t\r]/;
const protect = (v) => (typeof v === 'string' && FORMULA.test(v) ? `'${v}` : v);
const unprotect = (v) => (typeof v === 'string' && /^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);

function parseFile(buffer) {
  const content = buffer.toString('utf8');
  if (content.includes('�')) throw new HttpError(400, 'Fișierul nu este codat UTF-8');
  try {
    return parse(content, { bom: true, skip_empty_lines: true, relax_column_count: true, trim: false });
  } catch (err) {
    throw new HttpError(400, 'Fișierul CSV nu poate fi citit', [{ field: 'file', message: `Linia ${err.lines || '?'}: format CSV invalid (ghilimele neînchise?)` }]);
  }
}

function checkHeader(header) {
  const cols = header.map((h) => String(h).trim().toLowerCase());
  const missing = REQUIRED.filter((c) => !cols.includes(c));
  const unknown = cols.filter((c) => !ALLOWED.includes(c));
  const duplicated = cols.filter((c, i) => cols.indexOf(c) !== i);
  if (missing.length || unknown.length || duplicated.length) {
    const details = [];
    if (missing.length) details.push({ field: 'header', message: `Coloane lipsă: ${missing.join(', ')}` });
    if (unknown.length) details.push({ field: 'header', message: `Coloane necunoscute: ${unknown.join(', ')}` });
    if (duplicated.length) details.push({ field: 'header', message: `Coloane duplicate: ${duplicated.join(', ')}` });
    details.push({ field: 'header', message: `Coloane așteptate: ${ALLOWED.join(', ')}` });
    throw new HttpError(400, 'Antetul fișierului CSV este invalid', details);
  }
  return cols;
}

// Transformă un rând CSV într-o întrebare validată; returnează { question, chapter } sau { reason }.
function rowToQuestion(cols, record) {
  if (record.length !== cols.length) return { reason: `Număr greșit de coloane (${record.length} în loc de ${cols.length})` };
  const row = {};
  cols.forEach((c, i) => { row[c] = unprotect(String(record[i] ?? '').trim()); });

  const chapter = row.chapter;
  if (!chapter || chapter.length > 100) return { reason: 'Capitolul este obligatoriu (maxim 100 de caractere)' };

  const texts = OPTION_COLUMNS.map((c) => row[c] || '');
  const lastFilled = texts.reduce((last, t, i) => (t ? i : last), -1);
  const filled = texts.slice(0, lastFilled + 1);
  if (filled.some((t) => !t)) return { reason: 'Variantele trebuie completate fără goluri între ele' };
  if (filled.length < 2) return { reason: 'Sunt necesare cel puțin 2 variante' };

  const correct = Number(row.correct);
  if (!Number.isInteger(correct) || correct < 1 || correct > filled.length) {
    return { reason: `Variantă corectă invalidă (correct = ${row.correct || 'gol'}, există ${filled.length} variante)` };
  }

  const { value, errors } = checkQuestion({
    text: row.text,
    difficulty: row.difficulty,
    explanation: row.explanation,
    options: filled.map((t, i) => ({ text: t, isCorrect: i + 1 === correct })),
  });
  if (errors.length) return { reason: errors.map((e) => e.message).join('; ') };
  return { chapter, question: value };
}

async function importQuestions(user, subjectId, file) {
  await assertCanManageSubject(user, subjectId);
  if (!file) throw new HttpError(400, 'Date invalide', [{ field: 'file', message: 'Selectați un fișier CSV' }]);
  if (!/\.csv$/i.test(file.originalname)) throw new HttpError(400, 'Date invalide', [{ field: 'file', message: 'Sunt acceptate doar fișiere .csv' }]);

  const records = parseFile(file.buffer);
  if (!records.length) throw new HttpError(400, 'Fișierul CSV este gol');
  const cols = checkHeader(records[0]);
  const dataRows = records.slice(1);
  if (!dataRows.length) throw new HttpError(400, 'Fișierul nu conține rânduri de date');
  if (dataRows.length > MAX_ROWS) throw new HttpError(400, `Fișierul poate conține cel mult ${MAX_ROWS} de rânduri`);

  const report = { imported: 0, skipped: 0, rejected: 0, createdChapters: [], errors: [], skippedRows: [] };

  await db.withTransaction(async (client) => {
    const existing = await client.query('SELECT id, name FROM chapters WHERE subject_id = $1', [subjectId]);
    const chapters = new Map(existing.rows.map((c) => [c.name.toLowerCase(), c.id]));
    let nextPosition = existing.rowCount;

    for (let i = 0; i < dataRows.length; i++) {
      const rowNumber = i + 2; // rândul 1 este antetul
      const parsed = rowToQuestion(cols, dataRows[i]);
      if (parsed.reason) {
        report.rejected++;
        report.errors.push({ row: rowNumber, reason: parsed.reason });
        continue;
      }

      let chapterId = chapters.get(parsed.chapter.toLowerCase());
      if (!chapterId) {
        const created = await client.query(
          'INSERT INTO chapters (subject_id, name, position) VALUES ($1, $2, $3) RETURNING id',
          [subjectId, parsed.chapter, ++nextPosition]);
        chapterId = created.rows[0].id;
        chapters.set(parsed.chapter.toLowerCase(), chapterId);
        report.createdChapters.push(parsed.chapter);
      }

      // SAVEPOINT: o eroare neașteptată pe un rând nu anulează rândurile valide deja importate.
      await client.query('SAVEPOINT row_sp');
      try {
        const id = await insertQuestion(client, { chapterId, authorId: user.id, question: parsed.question });
        await client.query('RELEASE SAVEPOINT row_sp');
        if (id) report.imported++;
        else { report.skipped++; report.skippedRows.push({ row: rowNumber, reason: 'Duplicat (întrebarea există deja în capitol)' }); }
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT row_sp');
        report.rejected++;
        report.errors.push({ row: rowNumber, reason: 'Rândul nu a putut fi salvat' });
      }
    }

    await client.query(
      'INSERT INTO import_logs (user_id, subject_id, filename, imported, skipped, rejected) VALUES ($1, $2, $3, $4, $5, $6)',
      [user.id, subjectId, file.originalname.slice(0, 255), report.imported, report.skipped, report.rejected]);
  });

  return report;
}

async function exportQuestions(user, subjectId) {
  await assertCanManageSubject(user, subjectId);
  const { rows } = await db.query(
    `SELECT c.name AS chapter, q.text, q.difficulty, q.explanation,
            json_agg(json_build_object('text', o.text, 'isCorrect', o.is_correct) ORDER BY o.position) AS options
       FROM questions q JOIN chapters c ON c.id = q.chapter_id JOIN answer_options o ON o.question_id = q.id
      WHERE c.subject_id = $1 AND q.is_active
      GROUP BY q.id, c.name, c.position
      ORDER BY c.position, q.id`, [subjectId]);

  const records = rows.map((q) => {
    const opts = OPTION_COLUMNS.map((_, i) => (q.options[i] ? q.options[i].text : ''));
    const correct = q.options.findIndex((o) => o.isCorrect) + 1;
    return [q.chapter, q.text, q.difficulty, ...opts, String(correct), q.explanation || ''].map(protect);
  });
  return '﻿' + stringify([EXPORT_HEADER, ...records], { quoted_string: true });
}

module.exports = { importQuestions, exportQuestions, EXPORT_HEADER };
