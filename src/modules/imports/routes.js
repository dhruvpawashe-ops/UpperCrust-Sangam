'use strict';
const router = require('express').Router();
const multer = require('multer');
const svc = require('./service');
const sipImporter = require('../sips/importer');
const txnImporter = require('../txns/importer');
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
  if (!req.file) throw badRequest('Attach an NJ report (.xls / .xlsx): Investor List, Business Insight, SIP report or Processed Transaction Detail');
  const file = { buffer: req.file.buffer, fileName: req.file.originalname };
  const staged = await svc.stage(file, ctx(req));
  // The SIP report and the transaction report have their own stores; one upload box takes every report.
  const own = { sip_report: sipImporter, txn_report: txnImporter }[staged.delegate];
  res.status(201).json(own ? await own.stage(file, ctx(req)) : staged);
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
