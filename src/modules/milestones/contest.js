'use strict';
// Contest winner, posted when a contest ends (inside the transaction that closes it).
const { effective } = require('./settings');
const { record } = require('./post');

async function won(c, contest, winners) {
  const S = await effective(c);
  if (!S.contest_won.enabled) return 0;
  const real = winners.filter((w) => w.value !== null && Number(w.value) > 0);
  let n = 0;
  for (const w of real) {
    const shared = real.length > 1 ? ` (joint winner with ${real.filter((x) => x.id !== w.id).map((x) => x.full_name).join(', ')})` : '';
    if (await record(c, { key: `contest_won:${contest.id}:${w.id}`, rule: 'contest_won', userId: w.id, sourceRef: `contest:${contest.id}`,
      title: `${w.full_name} won ${contest.title} 🏆${shared}`, body: contest.prize ? `Prize: ${contest.prize}` : null })) n += 1;
  }
  return n;
}

module.exports = { won };
