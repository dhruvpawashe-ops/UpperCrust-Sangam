'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, text, page, money, dateStr } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

router.use(requirePerm('sales.work'));

router.get('/', ah(async (req, res) => {
  const f = parse(page.extend({
    status: z.enum(['open', 'closed']).default('open'),
    type: z.string().max(40).optional(),
    kind: z.enum(['sales', 'service', 'alert']).optional(),
    priority: z.coerce.number().int().min(1).max(3).optional(),
    ownerId: uuid.optional(),
    overdue: z.coerce.boolean().optional(),
    untouched: z.coerce.boolean().optional(),
  }), req.query);
  res.json(await svc.list(req.user, f));
}));

router.post('/', ah(async (req, res) => {
  const data = parse(z.object({
    investorId: uuid, kind: z.enum(['sales', 'service']), title: text(200).min(3), detail: text(2000).optional(),
    potentialValue: money.optional(), priority: z.number().int().min(1).max(3).default(2), dueDate: dateStr.optional(),
  }), req.body);
  res.status(201).json(await svc.createManual(req.user, data, ctx(req)));
}));

router.patch('/:id', ah(async (req, res) => {
  const data = parse(z.object({
    status: z.enum(['open', 'in_progress', 'converted', 'lost', 'dismissed']), reason: text(500).optional(),
  }), req.body);
  res.json(await svc.updateStatus(req.user, parse(uuid, req.params.id), data, ctx(req)));
}));

module.exports = router;
