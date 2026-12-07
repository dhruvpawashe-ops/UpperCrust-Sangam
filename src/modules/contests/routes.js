'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, dateStr, text, money } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

router.get('/', ah(async (req, res) => res.json({ contests: await svc.list(req.user), metrics: svc.options() })));
router.get('/:id', ah(async (req, res) => res.json(await svc.get(req.user, parse(uuid, req.params.id)))));

router.post('/', requirePerm('contests.manage'), ah(async (req, res) => {
  const d = parse(z.object({
    title: text(120).min(3), description: text(1000).optional(), metric: z.string().max(30),
    startDate: dateStr, endDate: dateStr, targetValue: money.positive().optional(), prize: text(200).optional(),
    participantIds: z.array(uuid).max(200).optional(),
  }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

router.post('/:id/finish', requirePerm('contests.manage'), ah(async (req, res) => {
  res.json(await svc.finish(parse(uuid, req.params.id), req.user.id, ctx(req)));
}));

router.post('/:id/cancel', requirePerm('contests.manage'), ah(async (req, res) => {
  const { reason } = parse(z.object({ reason: text(300).min(3) }), req.body);
  await svc.cancel(parse(uuid, req.params.id), reason, ctx(req));
  res.json({ ok: true });
}));

module.exports = router;
