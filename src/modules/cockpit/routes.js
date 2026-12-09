'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, text } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

router.get('/grid', requirePerm('analytics.team'), ah(async (req, res) => res.json(await svc.grid(req.user))));

router.get('/trends', requirePerm('analytics.team'), ah(async (req, res) => {
  const { userId } = parse(z.object({ userId: uuid.optional() }), req.query);
  res.json(await svc.trends(req.user, userId));
}));

router.post('/reassign', requirePerm('clients.reassign'), ah(async (req, res) => {
  const d = parse(z.object({
    investorIds: z.array(uuid).max(5000).optional(),
    matching: z.object({ ownerId: uuid.optional(), unassigned: z.boolean().optional(), tier: z.enum(['platinum', 'gold', 'silver', 'bronze', 'dormant']).optional() }).optional(),
    toUserId: uuid.nullable(), reason: text(300).optional(),
  }), req.body);
  res.json(await svc.reassign(req.user, d, ctx(req)));
}));

router.post('/targets', requirePerm('targets.manage'), ah(async (req, res) => {
  const d = parse(z.object({
    userIds: z.array(uuid).min(1).max(200),
    periodStart: z.string().regex(/^\d{4}-\d{2}-01$/, 'first day of a month'),
    metric: text(40).min(1),
    targetValue: z.coerce.number().min(0),
  }), req.body);
  res.json(await svc.bulkTargets(req.user, d, ctx(req)));
}));

router.get('/exports', requirePerm('head.view'), ah(async (req, res) => res.json(await svc.exportsLog())));

module.exports = router;
