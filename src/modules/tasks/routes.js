'use strict';
const router = require('express').Router();
const svc = require('./service');
const { parse, z, uuid, optUuid, text, isoDateTime, dateStr } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');
const { forbidden } = require('../../lib/errors');
const board = require('./board');

const PRI = z.enum(['low', 'medium', 'high', 'critical']);
const REPEAT = z.enum(['daily', 'weekly', 'monthly']);
const TEAM_VIEWERS = ['admin', 'head', 'management', 'ops_manager'];

router.get('/', ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(z.object({
    view: z.enum(['mine', 'delegated', 'all', 'ops']).default('mine'),
    status: z.enum(['open', 'closed']).default('open'),
    assigneeId: uuid.optional(), overdue: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    givenBy: uuid.optional(), q: z.string().max(80).optional(),
  }), req.query)));
}));

// Ops team board: each person's open, overdue and finished work.
router.get('/board', ah(async (req, res) => {
  if (!TEAM_VIEWERS.includes(req.user.role)) throw forbidden('Only the ops manager and leadership see the team board');
  res.json(await board.opsBoard());
}));

router.get('/:id', ah(async (req, res) => res.json(await svc.detail(req.user, parse(uuid, req.params.id)))));

router.post('/', ah(async (req, res) => {
  const d = parse(z.object({
    title: text(200).min(2), description: text(2000).optional(), priority: PRI.default('medium'),
    dueAt: isoDateTime, assignedTo: optUuid, investorId: optUuid,
    givenBy: optUuid, givenByName: text(120).optional(), givenOn: dateStr.optional(),
    repeat: REPEAT.optional(), ticketId: optUuid, steps: z.array(text(200)).max(30).optional(),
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
    repeat: REPEAT.nullable(), investorId: uuid.nullable(), ticketId: uuid.nullable(),
  }).partial(), req.body);
  res.json(await svc.update(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

// Steps inside a task.
router.post('/:id/steps', ah(async (req, res) => {
  const { titles } = parse(z.object({ titles: z.array(text(200).min(1)).min(1).max(30) }), req.body);
  res.status(201).json(await svc.addSteps(req.user, parse(uuid, req.params.id), titles, ctx(req)));
}));
router.patch('/:id/steps/:stepId', ah(async (req, res) => {
  const d = parse(z.object({ done: z.boolean().optional(), title: text(200).min(1).optional() }), req.body);
  const id = parse(uuid, req.params.id); const stepId = parse(uuid, req.params.stepId);
  if (d.title) await svc.renameStep(req.user, id, stepId, d.title, ctx(req));
  res.json(d.done === undefined ? { ok: true } : await svc.tickStep(req.user, id, stepId, d.done, ctx(req)));
}));
router.delete('/:id/steps/:stepId', ah(async (req, res) => {
  res.json(await svc.removeStep(req.user, parse(uuid, req.params.id), parse(uuid, req.params.stepId), ctx(req)));
}));

module.exports = router;
