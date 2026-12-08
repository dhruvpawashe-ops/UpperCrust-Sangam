'use strict';
const router = require('express').Router();
const svc = require('./service');
const card = require('./card');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, dateStr, money, text } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');
const { assertInvestorAccess } = require('../investors/access');

const body = z.object({
  productCode: text(40).min(1),
  provider: text(120).nullable(),
  plan: text(160).nullable(),
  reference: text(60).nullable(),
  invested: money.nullable(),
  currentValue: money.nullable(),
  valueAsOf: dateStr.nullable(),
  sumAssured: money.nullable(),
  premium: money.nullable(),
  premiumFreq: z.enum(['monthly', 'quarterly', 'half_yearly', 'yearly', 'single']).nullable(),
  rate: z.coerce.number().min(0).max(100).nullable(),
  startDate: dateStr.nullable(),
  maturityDate: dateStr.nullable(),
  renewalDate: dateStr.nullable(),
  throughUs: z.boolean(),
  status: z.enum(['active', 'matured', 'closed']),
  notes: text(1000).nullable(),
}).partial();

router.get('/due', requirePerm('investors.read'), ah(async (req, res) => {
  const { days, userId } = parse(z.object({ days: z.coerce.number().int().min(1).max(365).optional(), userId: uuid.optional() }), req.query);
  res.json(await svc.due(req.user, days, userId));
}));

router.get('/investor/:id', requirePerm('investors.read'), ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  await assertInvestorAccess(req.user, id);
  res.json(await svc.forInvestors([id]));
}));

router.post('/investor/:id', requirePerm('investors.edit'), ah(async (req, res) => {
  const d = parse(body.required({ productCode: true }), req.body);
  svc.validateKind(d);
  res.status(201).json({ id: await svc.create(req.user, parse(uuid, req.params.id), d, ctx(req)) });
}));

router.patch('/:id', requirePerm('investors.edit'), ah(async (req, res) => {
  const d = parse(body, req.body);
  svc.validateKind(d);
  await svc.update(req.user, parse(uuid, req.params.id), d, ctx(req));
  res.json({ ok: true });
}));

router.delete('/:id', requirePerm('investors.edit'), ah(async (req, res) => {
  await svc.remove(req.user, parse(uuid, req.params.id), ctx(req));
  res.json({ ok: true });
}));

// The one-page wealth card: one client, or the whole family.
router.get('/card/investor/:id', requirePerm('investors.read'), ah(async (req, res) => {
  res.json(await card.forInvestor(req.user, parse(uuid, req.params.id)));
}));
router.get('/card/family/:id', requirePerm('investors.read'), ah(async (req, res) => {
  res.json(await card.forFamily(req.user, parse(uuid, req.params.id)));
}));

module.exports = router;
