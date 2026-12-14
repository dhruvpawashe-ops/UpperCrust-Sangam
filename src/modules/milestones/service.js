'use strict';
// Automatic milestone posts on the team feed. The rules and their default amounts are in config/milestones.js.
const { afterNjCommit } = require('./upload');
const { run: daily } = require('./daily');
const { won: contestWon } = require('./contest');
const { undo } = require('./post');

module.exports = { afterNjCommit, daily, contestWon, undo };
