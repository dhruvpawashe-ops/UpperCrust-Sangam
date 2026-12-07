'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { targetMetrics } = require('../../config/business');
const { parse, z, uuid, money } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');
const { todayIST, monthStart } = require('../../lib/dates');

const month = z.string().regex(/^\d{4}-\d{2}$/, 'must be YYYY-MM');

router.get('/', ah(async (req, res) => {
  const { month: m } = parse(z.object({ month: month.optional() }), req.query);
  res.json(await svc.progress(req.user, m ? `${m}-01` : monthStart(todayIST())));
}));

router.put('/', requirePerm('targets.manage'), ah(async (req, res) => {
  const d = parse(z.object({ userId: uuid, month, metric: z.enum(targetMetrics), targetValue: money }), req.body);
  res.json(await svc.upsert(req.user, { ...d, periodStart: `${d.month}-01` }, ctx(req)));
}));

router.delete('/:id', requirePerm('targets.manage'), ah(async (req, res) => {
  await svc.remove(req.user, parse(uuid, req.params.id), ctx(req));
  res.json({ ok: true });
}));

module.exports = router;
