'use strict';
const router = require('express').Router();
const svc = require('./service');
const exports_ = require('../exports/service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, dateStr, text, page } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const filters = page.extend({
  q: z.string().trim().max(100).optional(),
  tier: z.enum(['platinum', 'gold', 'silver', 'bronze', 'dormant']).optional(),
  ownerId: uuid.optional(),
  unassigned: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  householdId: uuid.optional(),
  segment: z.enum(['no_sip', 'sip', 'new', 'dormant', 'not_contacted_90', 'everyone']).optional(),
  sort: z.string().max(20).optional(),
  inFeed: z.enum(['latest', 'all']).default('latest'),
});

router.get('/', requirePerm('investors.read'), ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(filters, req.query)));
}));

router.get('/export.xlsx', requirePerm('investors.read'), ah(async (req, res) => {
  const f = parse(filters, req.query);
  const data = await svc.exportRows(req.user, f);
  const { file, buffer } = await exports_.build({ name: 'Clients', ...data }, ctx(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file)}`);
  res.send(buffer);
}));

router.get('/households/:id', requirePerm('investors.read'), ah(async (req, res) => {
  res.json(await svc.household(req.user, parse(uuid, req.params.id)));
}));

router.get('/:id', requirePerm('investors.read'), ah(async (req, res) => {
  res.json(await svc.get360(req.user, parse(uuid, req.params.id)));
}));

const profile = z.object({
  mobile: z.string().trim().regex(/^\+?\d{10,13}$/, 'invalid mobile').nullable(),
  email: z.string().trim().email().max(200).nullable(),
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'invalid PAN').nullable(),
  dob: dateStr.nullable(),
  anniversary: dateStr.nullable(),
  city: text(80).nullable(),
  occupation: text(80).nullable(),
  riskProfile: z.enum(['conservative', 'moderate', 'balanced', 'growth', 'aggressive']).nullable(),
  kycStatus: z.enum(['verified', 'registered', 'on_hold', 'rejected', 'unknown']).nullable(),
  nomineeStatus: z.enum(['registered', 'opted_out', 'pending', 'unknown']).nullable(),
  preferredChannel: z.enum(['call', 'whatsapp', 'email', 'meeting']).nullable(),
  profileNotes: text(2000).nullable(),
  tags: z.array(text(30)).max(20),
}).partial();

router.patch('/:id', requirePerm('investors.edit'), ah(async (req, res) => {
  await svc.updateProfile(req.user, parse(uuid, req.params.id), parse(profile, req.body), ctx(req));
  res.json(await svc.get360(req.user, req.params.id));
}));

router.post('/:id/reveal-pan', requirePerm('investors.edit'), ah(async (req, res) => {
  res.json({ pan: await svc.revealPan(req.user, parse(uuid, req.params.id), ctx(req)) });
}));

module.exports = router;
