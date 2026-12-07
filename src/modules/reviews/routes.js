'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, dateStr, text } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const quarter = z.string().regex(/^FY\d{2}-Q[1-4]$/, 'like FY27-Q3');

router.get('/config', ah(async (req, res) => res.json(await svc.config({ includeInactive: req.query.all === '1' }))));

router.get('/coverage', requirePerm('sales.work'), ah(async (req, res) => {
  res.json(await svc.coverage(req.user, parse(z.object({ quarter: quarter.optional(), ownerId: uuid.optional() }), req.query)));
}));

router.get('/', requirePerm('sales.work'), ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(z.object({ quarter: quarter.optional(), rmId: uuid.optional(),
    verification: z.enum(['pending', 'verified', 'flagged']).optional(), investorId: uuid.optional() }), req.query)));
}));

router.post('/', requirePerm('sales.work'), ah(async (req, res) => {
  const d = parse(z.object({
    investorId: uuid,
    meetingDate: dateStr,
    mode: z.enum(['in_person_office', 'in_person_client', 'video', 'phone']),
    location: text(200).optional(),
    durationMin: z.number().int().min(5).max(600).optional(),
    familyCovered: z.array(uuid).max(30).optional(),
    answers: z.record(z.string().max(40), z.any()),
    products: z.array(z.object({ code: z.string().max(40), holds: z.boolean(), interested: z.boolean().optional() })).max(60),
    nextMeeting: dateStr.optional(),
  }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

router.get('/:id', requirePerm('sales.work'), ah(async (req, res) => res.json(await svc.get(req.user, parse(uuid, req.params.id)))));

router.post('/:id/verify', requirePerm('reviews.verify'), ah(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['verified', 'flagged']), note: text(500).optional() }), req.body);
  res.json(await svc.verify(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

// ── Admin: questionnaire + product catalogue ──
const admin = requirePerm('users.manage');
const KINDS = ['text', 'textarea', 'select', 'multiselect', 'rating', 'yesno', 'amount', 'date'];

router.post('/questions', admin, ah(async (req, res) => {
  const d = parse(z.object({ code: z.string().regex(/^[a-z][a-z0-9_]{2,39}$/), prompt: text(300).min(5), help: text(300).optional(),
    kind: z.enum(KINDS), options: z.array(text(80)).max(30).optional(), required: z.boolean().optional(),
    sort: z.number().int().optional() }), req.body);
  res.status(201).json(await svc.addQuestion(d, ctx(req)));
}));

router.patch('/questions/:id', admin, ah(async (req, res) => {
  const d = parse(z.object({ prompt: text(300).min(5), help: text(300), required: z.boolean(), isActive: z.boolean(),
    sort: z.number().int(), options: z.array(text(80)).max(30) }).partial(), req.body);
  res.json(await svc.updateQuestion(parse(z.coerce.number().int(), req.params.id), d, ctx(req)));
}));

router.put('/products', admin, ah(async (req, res) => {
  const d = parse(z.object({ code: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/), name: text(100).min(2),
    category: z.enum(['protection', 'investment', 'fixed_income', 'retirement', 'estate', 'other']),
    sort: z.number().int().optional(), isActive: z.boolean().optional() }), req.body);
  res.json(await svc.upsertProduct(d, ctx(req)));
}));

module.exports = router;
