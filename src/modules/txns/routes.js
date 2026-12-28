'use strict';
// /api/transactions: the Transactions page (STP, SWP, redemptions, switches) and its report uploads.
const router = require('express').Router();
const svc = require('./service');
const importer = require('./importer');
const exports_ = require('../exports/service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, dateStr } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const filters = z.object({
  from: dateStr.optional(), to: dateStr.optional(), userId: uuid.optional(),
  kind: z.string().regex(/^[a-z_,]{1,200}$/).optional(), q: z.string().max(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
});
const see = requirePerm('investors.read');

router.get('/summary', see, ah(async (req, res) => res.json(await svc.summary(req.user, parse(filters, req.query)))));
router.get('/', see, ah(async (req, res) => res.json(await svc.list(req.user, parse(filters, req.query)))));
router.get('/export.xlsx', see, ah(async (req, res) => {
  const data = await svc.exportRows(req.user, parse(filters, req.query));
  const { file, buffer } = await exports_.build({ name: 'Transactions', ...data }, ctx(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file)}`);
  res.send(buffer);
}));

router.get('/batches', requirePerm('imports.view', 'imports.manage'), ah(async (req, res) => res.json(await importer.list())));
router.post('/batches/:id/commit', requirePerm('imports.manage'), ah(async (req, res) => res.json(await importer.commit(parse(uuid, req.params.id), ctx(req)))));
router.post('/batches/:id/discard', requirePerm('imports.manage'), ah(async (req, res) => {
  await importer.discard(parse(uuid, req.params.id), ctx(req)); res.json({ ok: true });
}));
router.post('/batches/:id/revert', requirePerm('users.manage'), ah(async (req, res) => res.json(await importer.revert(parse(uuid, req.params.id), ctx(req)))));

module.exports = router;
