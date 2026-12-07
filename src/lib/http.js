'use strict';
// Wraps async route handlers so rejected promises reach the error middleware.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
module.exports = { ah };
