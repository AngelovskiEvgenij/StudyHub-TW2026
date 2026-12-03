const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { validate } = require('../utils/validate');
const statsService = require('../services/statsService');
const { getActiveSubject } = require('../services/accessService');

const router = express.Router();

router.get('/attempts', asyncHandler(async (req, res) => {
  const { subject } = validate(req.query).int('subject', { optional: true, label: 'Materia' }).done();
  res.json(await statsService.history(req.user, subject));
}));

router.get('/progress', asyncHandler(async (req, res) => {
  const { subject } = validate(req.query).int('subject', { label: 'Materia' }).done();
  await getActiveSubject(subject);
  res.json(await statsService.progress(req.user, subject));
}));

module.exports = router;
