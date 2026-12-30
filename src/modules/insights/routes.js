'use strict';
const router = require('express').Router();
const { requirePerm } = require('../../middleware/rbac');
const { z, parse, uuid } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const svc = require('./service');
const lists = require('./lists');
const { firm } = require('./firm');
const { scores } = require('./score');
const { ownerScope } = require('./scope');

const who = z.object({ userId: uuid.optional() });

router.get('/book', requirePerm('sales.work', 'analytics.team'), ah(async (req, res) => {
  const { userId } = parse(who, req.query);
  res.json(await svc.book(req.user, userId));
}));
router.get('/leaderboard', requirePerm('sales.work', 'analytics.team'), ah(async (req, res) => res.json(await svc.leaderboard())));

router.get('/lists', requirePerm('sales.work', 'analytics.team'), ah(async (req, res) => {
  const { userId } = parse(who, req.query);
  res.json(await lists.counts(req.user, userId));
}));
router.get('/lists/:kind', requirePerm('sales.work', 'analytics.team'), ah(async (req, res) => {
  const { kind } = parse(z.object({ kind: z.enum(lists.KINDS) }), req.params);
  const { userId } = parse(who, req.query);
  res.json(await lists.rows(kind, req.user, userId));
}));

// One RM's book health score (an RM sees their own; leaders can pick anyone).
router.get('/score', requirePerm('sales.work', 'analytics.team'), ah(async (req, res) => {
  const { userId } = parse(who, req.query);
  const id = userId || req.user.id;
  ownerScope(req.user, id, []);
  res.json((await scores([id]))[id] || null);
}));

router.get('/segments', requirePerm('sales.work', 'analytics.team'), ah(async (req, res) => res.json(await require('./segments').segments(req.user, parse(who, req.query)))));
router.get('/firm', requirePerm('analytics.team'), ah(async (req, res) => res.json(await firm())));

module.exports = router;
