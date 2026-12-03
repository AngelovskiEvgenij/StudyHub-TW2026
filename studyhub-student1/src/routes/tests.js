const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { validate, idParam } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');
const testService = require('../services/testService');

const tests = express.Router();
const attempts = express.Router();

// Generează testul de exersare și returnează direct rezolvarea deschisă (fără răspunsurile corecte).
tests.post('/practice', requireRole('student'), asyncHandler(async (req, res) => {
  const input = validate(req.body)
    .int('subjectId', { label: 'Materia' })
    .intArray('chapterIds', { optional: true, label: 'Capitolele' })
    .int('count', { min: 1, max: testService.MAX_QUESTIONS, label: 'Numărul de întrebări' })
    .done();
  const attemptId = await testService.generatePractice(req.user, input);
  res.status(201).json(await testService.getAttempt(req.user, attemptId));
}));

attempts.get('/:id', asyncHandler(async (req, res) => {
  res.json(await testService.getAttempt(req.user, idParam(req.params.id)));
}));

attempts.post('/:id/submit', requireRole('student'), asyncHandler(async (req, res) => {
  res.json(await testService.submit(req.user, idParam(req.params.id), req.body));
}));

module.exports = { tests, attempts };
