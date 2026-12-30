'use strict';
const router = require('express').Router();
const svc = require('./service');
const importer = require('./importer');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const q = z.object({ userId: uuid.optional(), month: z.string().regex(/^\d{4}-\d{2}$/).optional() });
const see = requirePerm('sales.work', 'analytics.team');

router.get('/overview', see, ah(async (req, res) => res.json(await svc.overview(req.user, parse(q, req.query)))));
router.get('/bounces', see, ah(async (req, res) => res.json(await svc.bounces(req.user, parse(q, req.query)))));
router.get('/closed', see, ah(async (req, res) => res.json(await svc.closed(req.user, parse(q, req.query)))));
router.get('/calendar', see, ah(async (req, res) => {
  const d = parse(q.extend({ days: z.coerce.number().int().min(1).max(31).optional() }), req.query);
  res.json(await svc.calendar(req.user, d));
}));
router.get('/analysis', see, ah(async (req, res) => res.json(await require('./analysis').analysis(req.user, parse(q, req.query)))));
router.get('/by-rm', requirePerm('analytics.team'), ah(async (req, res) => res.json(await svc.byRm(req.user, parse(q, req.query)))));
router.get('/investor/:id', requirePerm('investors.read'), ah(async (req, res) => res.json(await svc.forInvestor(req.user, parse(uuid, req.params.id)))));

router.get('/batches', requirePerm('imports.view', 'imports.manage'), ah(async (req, res) => res.json(await importer.list())));
router.post('/batches/:id/commit', requirePerm('imports.manage'), ah(async (req, res) => res.json(await importer.commit(parse(uuid, req.params.id), ctx(req)))));
router.post('/batches/:id/discard', requirePerm('imports.manage'), ah(async (req, res) => {
  await importer.discard(parse(uuid, req.params.id), ctx(req)); res.json({ ok: true });
}));
router.post('/batches/:id/revert', requirePerm('users.manage'), ah(async (req, res) => res.json(await importer.revert(parse(uuid, req.params.id), ctx(req)))));

module.exports = router;
