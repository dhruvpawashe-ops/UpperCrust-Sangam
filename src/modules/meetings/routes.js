'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, text } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const action = z.object({ title: text(200).min(3), dueOn: day, priority: z.enum(['low', 'medium', 'high', 'critical']).optional() });
const notes = {
  rating: z.coerce.number().int().min(1).max(5).nullable().optional(),
  strengths: text(4000).nullable().optional(), concerns: text(4000).nullable().optional(), notes: text(10000).nullable().optional(),
  nextMeeting: day.nullable().optional(), actions: z.array(action).max(30).optional(),
};

// Everything about one RM for the meeting screen.
router.get('/pack/:rmId', requirePerm('meetings.manage'), ah(async (req, res) => {
  const { from, to } = parse(z.object({ from: day, to: day }), req.query);
  res.json(await svc.pack(req.user, parse(uuid, req.params.rmId), { from, to }));
}));

router.get('/', ah(async (req, res) => {
  const { rmId } = parse(z.object({ rmId: uuid.optional() }), req.query);
  res.json(await svc.list(req.user, rmId));
}));

router.get('/:id', ah(async (req, res) => res.json(await svc.get(req.user, parse(uuid, req.params.id)))));

router.post('/', requirePerm('meetings.manage'), ah(async (req, res) => {
  const d = parse(z.object({ rmId: uuid, heldOn: day, periodFrom: day, periodTo: day, ...notes }), req.body);
  res.status(201).json({ id: await svc.create(req.user, d, ctx(req)) });
}));

router.patch('/:id', requirePerm('meetings.manage'), ah(async (req, res) => {
  await svc.update(req.user, parse(uuid, req.params.id), parse(z.object(notes), req.body), ctx(req));
  res.json({ ok: true });
}));

router.delete('/:id', requirePerm('meetings.manage'), ah(async (req, res) => {
  await svc.remove(req.user, parse(uuid, req.params.id), ctx(req));
  res.json({ ok: true });
}));

module.exports = router;
