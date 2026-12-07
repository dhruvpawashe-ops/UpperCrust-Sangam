'use strict';
const router = require('express').Router();
const multer = require('multer');
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, uuid } = require('../../lib/validate');
const { badRequest } = require('../../lib/errors');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.(xls|xlsx)$/i.test(file.originalname)),
});

router.get('/', requirePerm('imports.view', 'imports.manage'), ah(async (req, res) => res.json(await svc.list())));

router.post('/', requirePerm('imports.manage'), upload.single('file'), ah(async (req, res) => {
  if (!req.file) throw badRequest('Attach the NJ Business Insight Report (.xls / .xlsx)');
  res.status(201).json(await svc.stage({ buffer: req.file.buffer, fileName: req.file.originalname }, ctx(req)));
}));

router.post('/:id/commit', requirePerm('imports.manage'), ah(async (req, res) => {
  res.json(await svc.commit(parse(uuid, req.params.id), ctx(req)));
}));

router.post('/:id/discard', requirePerm('imports.manage'), ah(async (req, res) => {
  await svc.discard(parse(uuid, req.params.id), ctx(req));
  res.json({ ok: true });
}));

router.post('/:id/revert', requirePerm('users.manage'), ah(async (req, res) => {
  res.json(await svc.revert(parse(uuid, req.params.id), ctx(req)));
}));

module.exports = router;
