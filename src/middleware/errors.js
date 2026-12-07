'use strict';
const { AppError } = require('../lib/errors');

function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Route not found' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) return res.status(err.status).json({ error: err.message, details: err.details });
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File too large' });
  if (err?.code === '23505') return res.status(409).json({ error: 'Duplicate record', details: err.detail });
  if (err?.code === '23503') return res.status(400).json({ error: 'Referenced record does not exist' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON' });
  console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: 'Something went wrong. It has been logged.' });
}

module.exports = { notFoundHandler, errorHandler };
