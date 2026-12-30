'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { ah } = require('../../lib/http');

router.get('/overview', ah(async (req, res) => res.json(await svc.overview(req.user))));
router.get('/changes', requirePerm('investors.read'), ah(async (req, res) => res.json(await svc.changes(req.user, {}))));
router.get('/concentration', requirePerm('investors.read'), ah(async (req, res) => res.json(await svc.concentration(req.user))));
router.get('/leaderboard', requirePerm('analytics.team'), ah(async (req, res) => res.json(await svc.leaderboard(req.user))));
router.get('/momentum', requirePerm('analytics.team'), ah(async (req, res) => res.json(await require('./momentum').momentum())));
router.get('/ops-deep', requirePerm('analytics.ops', 'analytics.team'), ah(async (req, res) => res.json(await require('../tickets/analysis').analysis())));
router.get('/ops', requirePerm('analytics.ops', 'analytics.team'), ah(async (req, res) => res.json(await svc.ops())));

module.exports = router;
