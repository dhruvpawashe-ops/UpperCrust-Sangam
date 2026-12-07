'use strict';
const router = require('express').Router();
const svc = require('./service');
const { parse, z, uuid, dateStr } = require('../../lib/validate');
const { ah } = require('../../lib/http');

router.get('/', ah(async (req, res) => {
  const q = parse(z.object({
    userId: uuid.optional(),
    horizon: z.enum(['this_month', 'last_month', 'this_quarter', 'last_quarter', 'fy_to_date', 'last_30', 'last_90', 'custom']).default('this_month'),
    from: dateStr.optional(), to: dateStr.optional(),
  }), req.query);
  res.json(await svc.get(req.user, q));
}));

module.exports = router;
