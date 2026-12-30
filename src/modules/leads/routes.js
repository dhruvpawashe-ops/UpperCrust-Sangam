'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, optUuid, text, money, isoDateTime } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

router.use(requirePerm('sales.work'));

const STAGES = ['new', 'contacted', 'meeting', 'proposal', 'won', 'lost'];
const SOURCES = ['referral', 'existing_client', 'walk_in', 'seminar', 'social_media', 'website', 'cold_call', 'partner', 'other'];
const PRODUCTS = ['sip', 'lumpsum', 'elss', 'pms', 'insurance', 'fd_bonds', 'nps', 'other'];

const fields = {
  name: text(120).min(2), phone: z.string().trim().regex(/^\+?\d{10,13}$/, 'invalid phone').nullable(),
  email: z.string().trim().email().max(200).nullable(), city: text(80).nullable(), source: z.enum(SOURCES),
  expectedAmount: money.nullable(), productInterest: z.array(z.enum(PRODUCTS)).max(8),
  nextFollowupAt: isoDateTime.nullable(), notes: text(3000).nullable(), ownerId: optUuid,
};

router.get('/analysis', ah(async (req, res) => res.json(await require('./analysis').analysis(req.user))));
router.get('/', ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(z.object({ stage: z.enum(STAGES).optional(), ownerId: uuid.optional() }), req.query)));
}));

router.post('/', ah(async (req, res) => {
  const d = parse(z.object(fields).partial().required({ name: true, source: true }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

router.patch('/:id', ah(async (req, res) => {
  const d = parse(z.object({ ...fields, stage: z.enum(STAGES), lostReason: text(300).nullable(),
    convertedInvestorId: uuid.nullable() }).partial(), req.body);
  res.json(await svc.update(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

module.exports = router;
