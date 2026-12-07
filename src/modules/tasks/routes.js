'use strict';
const router = require('express').Router();
const svc = require('./service');
const { parse, z, uuid, optUuid, text, isoDateTime } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const PRI = z.enum(['low', 'medium', 'high', 'critical']);

router.get('/', ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(z.object({
    view: z.enum(['mine', 'delegated', 'all']).default('mine'),
    status: z.enum(['open', 'closed']).default('open'),
    assigneeId: uuid.optional(), overdue: z.coerce.boolean().optional(),
  }), req.query)));
}));

router.post('/', ah(async (req, res) => {
  const d = parse(z.object({
    title: text(200).min(2), description: text(2000).optional(), priority: PRI.default('medium'),
    dueAt: isoDateTime, assignedTo: optUuid, investorId: optUuid,
  }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

router.patch('/:id', ah(async (req, res) => {
  const d = parse(z.object({
    title: text(200).min(2), description: text(2000).nullable(), priority: PRI, dueAt: isoDateTime,
    assignedTo: uuid, status: z.enum(['open', 'in_progress', 'done', 'cancelled']),
  }).partial(), req.body);
  res.json(await svc.update(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

module.exports = router;
