'use strict';
const router = require('express').Router();
const svc = require('./service');
const { parse, z, uuid, optUuid, text, isoDateTime, dateStr } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const PRI = z.enum(['low', 'medium', 'high', 'critical']);

router.get('/', ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(z.object({
    view: z.enum(['mine', 'delegated', 'all', 'ops']).default('mine'),
    status: z.enum(['open', 'closed']).default('open'),
    assigneeId: uuid.optional(), overdue: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  }), req.query)));
}));

router.get('/:id', ah(async (req, res) => res.json(await svc.detail(req.user, parse(uuid, req.params.id)))));

router.post('/', ah(async (req, res) => {
  const d = parse(z.object({
    title: text(200).min(2), description: text(2000).optional(), priority: PRI.default('medium'),
    dueAt: isoDateTime, assignedTo: optUuid, investorId: optUuid,
    givenBy: optUuid, givenByName: text(120).optional(), givenOn: dateStr.optional(),
  }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

// Edits, status and progress changes, and progress notes ("note") all come through here; each is logged.
router.patch('/:id', ah(async (req, res) => {
  const d = parse(z.object({
    title: text(200).min(2), description: text(2000).nullable(), priority: PRI, dueAt: isoDateTime,
    assignedTo: uuid, status: z.enum(['open', 'in_progress', 'done', 'cancelled']),
    progress: z.number().int().min(0).max(100), waitingOn: text(200).nullable(), note: text(2000).min(1),
    givenBy: uuid.nullable(), givenByName: text(120).nullable(), givenOn: dateStr.nullable(),
  }).partial(), req.body);
  res.json(await svc.update(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

module.exports = router;
