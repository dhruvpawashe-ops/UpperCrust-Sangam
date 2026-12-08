'use strict';
const router = require('express').Router();
const { requirePerm } = require('../../middleware/rbac');
const { z, parse, uuid } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const svc = require('./service');
const lists = require('./lists');
const { firm } = require('./firm');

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

router.get('/firm', requirePerm('analytics.team'), ah(async (req, res) => res.json(await firm())));

module.exports = router;
