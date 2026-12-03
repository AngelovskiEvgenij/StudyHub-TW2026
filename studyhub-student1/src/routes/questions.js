const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { idParam } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');
const questionService = require('../services/questionService');

const router = express.Router();
router.use(requireRole('teacher', 'admin'));

router.get('/:id', asyncHandler(async (req, res) => {
  res.json(await questionService.getForManagement(req.user, idParam(req.params.id)));
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = await questionService.update(req.user, idParam(req.params.id), req.body);
  res.json(await questionService.getForManagement(req.user, id));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  await questionService.remove(req.user, idParam(req.params.id));
  res.status(204).end();
}));

module.exports = router;
