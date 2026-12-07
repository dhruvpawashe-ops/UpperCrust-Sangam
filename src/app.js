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
        scriptSrc: ["'self'", 'https://cdnjs.cloudflare.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }));
  if (cfg.allowedOrigins.length) app.use(cors({ origin: cfg.allowedOrigins }));
  app.use(express.json({ limit: '1mb' }));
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
  api.use('/leads', require('./modules/leads/routes'));
  api.use('/tickets', require('./modules/tickets/routes'));
  api.use('/targets', require('./modules/targets/routes'));
  api.use('/reviews', require('./modules/reviews/routes'));
  api.use('/crosssell', require('./modules/crosssell/routes'));
  api.use('/contests', require('./modules/contests/routes'));
  api.use('/performance', require('./modules/performance/routes'));
  api.use('/head', require('./modules/head/routes'));
  api.use('/analytics', require('./modules/analytics/routes'));
  api.use('/notifications', require('./modules/notifications/routes'));
  api.use('/audit', require('./modules/audit/routes'));
  app.use('/api', api);
  app.use('/api', notFoundHandler);

  app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html', maxAge: cfg.isProd ? '1h' : 0 }));
  app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
