'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { authenticate, requirePasswordFresh } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errors');

function createApp(cfg) {
  const app = express();
  app.set('trust proxy', 1); // Railway sits behind one proxy
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],  // blob: ticket photos shown in the chat
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }));
  if (cfg.allowedOrigins.length) app.use(cors({ origin: cfg.allowedOrigins }));
  // Excel exports carry whole tables, so they get their own larger body limit (set on that route).
  const json = express.json({ limit: '1mb' });
  app.use((req, res, next) => (req.path === '/api/exports' ? next() : json(req, res, next)));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));

  app.get('/health', (req, res) => res.json({ ok: true, version: '3.0.0', ts: new Date().toISOString() }));

  app.use('/api/auth', require('./modules/auth/routes'));

  const api = express.Router();
  api.use(authenticate, requirePasswordFresh);
  api.use('/org', require('./modules/org/routes'));
  api.use('/imports', require('./modules/imports/routes'));
  api.use('/investors', require('./modules/investors/routes'));
  api.use('/opportunities', require('./modules/opportunities/routes'));
  api.use('/activities', require('./modules/activities/routes'));
  api.use('/tasks', require('./modules/tasks/routes'));
  api.use('/transactions', require('./modules/txns/routes'));
  api.use('/leads', require('./modules/leads/routes'));
  api.use('/tickets', require('./modules/tickets/routes'));
  api.use('/feed', require('./modules/feed/routes'));
  api.use('/milestones', require('./modules/milestones/routes'));
  api.use('/targets', require('./modules/targets/routes'));
  api.use('/reviews', require('./modules/reviews/routes'));
  api.use('/crosssell', require('./modules/crosssell/routes'));
  api.use('/contests', require('./modules/contests/routes'));
  api.use('/performance', require('./modules/performance/routes'));
  api.use('/head', require('./modules/head/routes'));
  api.use('/insights', require('./modules/insights/routes'));
  api.use('/holdings', require('./modules/holdings/routes'));
  api.use('/sips', require('./modules/sips/routes'));
  api.use('/cockpit', require('./modules/cockpit/routes'));
  api.use('/meetings', require('./modules/meetings/routes'));
  api.use('/exports', require('./modules/exports/routes'));
  api.use('/analytics', require('./modules/analytics/routes'));
  api.use('/notifications', require('./modules/notifications/routes'));
  api.use('/audit', require('./modules/audit/routes'));
  app.use('/api', api);
  app.use('/api', notFoundHandler);

  // React build (client/dist). Hashed assets are cached for a year; index.html is never cached so deploys show at once.
  const web = path.join(__dirname, '..', 'client', 'dist');
  app.use('/assets', express.static(path.join(web, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(web, { index: false, maxAge: 0 }));
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(web, 'index.html'), (err) => {
      if (err) res.status(503).type('text').send('Web app not built. Run: npm run build');
    });
  });

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
