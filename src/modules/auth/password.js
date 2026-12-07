'use strict';
const bcrypt = require('bcryptjs');
const { badRequest } = require('../../lib/errors');

const ROUNDS = 12;
function assertStrong(pw) {
  if (typeof pw !== 'string' || pw.length < 10 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    throw badRequest('Password must be at least 10 characters with letters and numbers');
  }
}
const hash = (pw) => bcrypt.hash(pw, ROUNDS);
const verify = (pw, h) => bcrypt.compare(pw, h);
module.exports = { assertStrong, hash, verify };
