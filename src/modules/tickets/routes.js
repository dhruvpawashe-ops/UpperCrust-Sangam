'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, optUuid, text, money } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const PRI = z.enum(['low', 'medium', 'high', 'critical']);

router.get('/categories', ah(async (req, res) => res.json(await svc.categories(req.query.all === '1'))));

router.patch('/categories/:id', requirePerm('tickets.config'), ah(async (req, res) => {
  const d = parse(z.object({ name: text(100).min(2), slaHours: z.number().int().min(1).max(2000),
    defaultPriority: PRI, checklist: text(500), isActive: z.boolean() }).partial(), req.body);
  res.json(await svc.updateCategory(parse(z.coerce.number().int(), req.params.id), d, ctx(req)));
}));

router.get('/', ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(z.object({
    view: z.enum(['active', 'closed', 'all']).default('active'),
    mine: z.coerce.boolean().optional(), raisedByMe: z.coerce.boolean().optional(),
    assigneeId: uuid.optional(), categoryId: z.coerce.number().int().optional(),
    status: z.string().max(20).optional(), breached: z.coerce.boolean().optional(), q: z.string().max(80).optional(),
  }), req.query)));
}));

router.post('/', requirePerm('tickets.raise'), ah(async (req, res) => {
  const d = parse(z.object({
    categoryId: z.number().int(), subject: text(200).min(3), description: text(5000).optional(), priority: PRI.optional(),
    investorId: optUuid, amount: money.optional(), amc: text(100).optional(), folio: text(40).optional(),
    scheme: text(200).optional(), assigneeId: optUuid,
  }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

router.get('/summary', ah(async (req, res) => res.json(await svc.summary(req.user))));

router.get('/:id', ah(async (req, res) => res.json(await svc.detail(req.user, parse(uuid, req.params.id)))));

router.post('/:id/transition', ah(async (req, res) => {
  const d = parse(z.object({
    status: z.enum(['in_progress', 'pending_client', 'pending_amc', 'resolved', 'closed', 'cancelled']),
    note: text(3000).optional(),
  }), req.body);
  res.json(await svc.transition(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

router.post('/:id/assign', ah(async (req, res) => {
  const { assigneeId } = parse(z.object({ assigneeId: uuid }), req.body);
  await svc.assign(req.user, parse(uuid, req.params.id), assigneeId, ctx(req));
  res.json({ ok: true });
}));

router.post('/:id/comments', ah(async (req, res) => {
  const d = parse(z.object({ body: text(5000).min(1), isInternal: z.boolean().optional() }), req.body);
  res.status(201).json(await svc.comment(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

module.exports = router;
