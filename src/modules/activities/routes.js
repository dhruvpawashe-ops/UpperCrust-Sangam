'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, optUuid, text, money, isoDateTime } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

router.use(requirePerm('sales.work'));

router.get('/', ah(async (req, res) => {
  const f = parse(z.object({
    userId: uuid.optional(), type: z.string().max(20).optional(),
    days: z.coerce.number().int().min(1).max(365).default(30),
  }), req.query);
  res.json(await svc.list(req.user, f));
}));

router.post('/', ah(async (req, res) => {
  const d = parse(z.object({
    type: z.enum(['call', 'meeting', 'whatsapp', 'email', 'review', 'note']),
    investorId: optUuid, leadId: optUuid, opportunityId: optUuid,
    subject: text(200).min(2), notes: text(5000).optional(),
    outcome: z.enum(['connected', 'not_reachable', 'interested', 'not_interested', 'follow_up', 'committed', 'completed']).optional(),
    amountCommitted: money.optional(),
    occurredAt: isoDateTime.optional(),
    followUp: z.object({ title: text(200).min(2), dueAt: isoDateTime }).optional(),
  }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

module.exports = router;
