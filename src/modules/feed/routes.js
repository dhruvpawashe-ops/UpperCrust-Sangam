'use strict';
const router = require('express').Router();
const svc = require('./service');
const { parse, z, uuid, text } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');
const { forbidden } = require('../../lib/errors');
const milestoneDetails = require('../milestones/details');

const post = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('post'), body: text(3000).min(1) }),
  z.object({ kind: z.literal('win'), body: text(3000).min(1) }),
  z.object({ kind: z.literal('event'), title: text(140).min(2), startsAt: z.string().datetime({ offset: true }), place: text(140).optional(), body: text(2000).optional() }),
  z.object({ kind: z.literal('client_meeting'), title: text(140).min(2), startsAt: z.string().datetime({ offset: true }), place: text(140).optional(),
    clientName: text(140).optional(), body: text(2000).optional() }),
]);

router.get('/', ah(async (req, res) => {
  const q = parse(z.object({ before: z.string().datetime({ offset: true }).optional(), kind: z.enum(['post', 'win', 'events']).optional() }), req.query);
  res.json(await svc.list(req.user, q));
}));
router.get('/upcoming', ah(async (req, res) => res.json(await svc.upcoming(req.user))));
router.post('/', ah(async (req, res) => res.status(201).json({ id: await svc.create(req.user, parse(post, req.body), ctx(req)) })));
router.delete('/:id', ah(async (req, res) => { await svc.remove(req.user, parse(uuid, req.params.id), ctx(req)); res.json({ ok: true }); }));
router.post('/:id/pin', ah(async (req, res) => {
  await svc.pin(req.user, parse(uuid, req.params.id), parse(z.object({ pinned: z.boolean() }), req.body).pinned); res.json({ ok: true });
}));
router.post('/:id/react', ah(async (req, res) => {
  const { reaction } = parse(z.object({ reaction: z.enum(['like', 'clap', 'celebrate', 'heart']) }), req.body);
  res.json(await svc.react(req.user, parse(uuid, req.params.id), reaction));
}));
router.post('/:id/rsvp', ah(async (req, res) => {
  const { answer } = parse(z.object({ answer: z.enum(['going', 'maybe', 'no']) }), req.body);
  await svc.rsvp(req.user, parse(uuid, req.params.id), answer); res.json({ ok: true });
}));
// What is behind a milestone (the clients and amounts): admin only.
router.get('/:id/details', ah(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden('Only an admin can see milestone details');
  res.json(await milestoneDetails.forPost(parse(uuid, req.params.id)));
}));
router.get('/:id/comments', ah(async (req, res) => res.json(await svc.comments(parse(uuid, req.params.id)))));
router.post('/:id/comments', ah(async (req, res) => {
  const { body } = parse(z.object({ body: text(1000).min(1) }), req.body);
  res.status(201).json({ id: await svc.comment(req.user, parse(uuid, req.params.id), body) });
}));
router.delete('/comments/:id', ah(async (req, res) => { await svc.removeComment(req.user, parse(uuid, req.params.id)); res.json({ ok: true }); }));

module.exports = router;
