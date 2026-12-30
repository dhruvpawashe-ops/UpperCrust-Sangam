'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, page } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { audit, ctx } = require('../../lib/audit');
const db = require('../../db/pool');

router.use(requirePerm('sales.work'));

const scope = z.object({ ownerId: uuid.optional(), tier: z.enum(['platinum', 'gold', 'silver', 'bronze']).optional() });
const listQ = scope.extend({ product: z.string().max(40), status: z.enum(['missing', 'interested', 'unknown', 'holds']).default('missing') });

router.get('/bands', ah(async (req, res) => res.json(await require('./bands').bands(req.user))));
router.get('/summary', ah(async (req, res) => res.json(await svc.summary(req.user, parse(scope, req.query)))));

router.get('/', ah(async (req, res) => {
  const f = parse(listQ.merge(page), req.query);
  res.json({ ...(await svc.list(req.user, f, { limit: f.pageSize, offset: (f.page - 1) * f.pageSize })), page: f.page, pageSize: f.pageSize });
}));

router.get('/export.csv', ah(async (req, res) => {
  const f = parse(listQ, req.query);
  const { csv, count } = await svc.exportCsv(req.user, f);
  await audit(db, { ...ctx(req), action: 'export', entity: 'crosssell', entityId: f.product, after: { ...f, rows: count } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="cross-sell-${f.product}-${f.status}.csv"`);
  res.send(`﻿${csv}`);
}));

module.exports = router;
