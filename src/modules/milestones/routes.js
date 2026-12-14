'use strict';
// Settings → Milestones: leadership switches rules on or off and sets the amounts.
const router = require('express').Router();
const svc = require('./settings');
const { parse, z } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');
const { forbidden } = require('../../lib/errors');

const LEADERS = ['admin', 'head', 'management'];
router.use((req, res, next) => (LEADERS.includes(req.user.role) ? next() : next(forbidden())));

router.get('/rules', ah(async (req, res) => res.json(await svc.list())));
router.patch('/rules/:code', ah(async (req, res) => {
  const d = parse(z.object({ enabled: z.boolean().optional(), steps: z.array(z.number().positive().max(1e12)).max(20).optional() }), req.body);
  res.json(await svc.update(req.params.code, d, ctx(req)));
}));

module.exports = router;
