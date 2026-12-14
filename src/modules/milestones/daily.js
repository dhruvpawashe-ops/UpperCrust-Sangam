'use strict';
// Morning check (9 am IST): birthdays, work anniversaries, targets hit since yesterday's uploads (activity
// targets move during the day), a clean SIP month once last month's SIP report is in, and quarterly reviews done.
const db = require('../../db/pool');
const { effective } = require('./settings');
const targets = require('./targets');
const { record, first } = require('./post');
const { todayIST, addDays, monthStart, monthEnd, fyQuarter } = require('../../lib/dates');
const { SALES_IN } = require('../../middleware/rbac');

async function birthdays(c, cfg, today) {
  if (!cfg.enabled) return 0;
  const { rows } = await c.query(
    `SELECT id, full_name FROM users WHERE is_active AND birth_date IS NOT NULL AND to_char(birth_date, 'MM-DD') = $1`, [today.slice(5)]);
  let n = 0;
  for (const u of rows) {
    if (await record(c, { key: `birthday:${u.id}:${today.slice(0, 4)}`, rule: 'birthday', userId: u.id, sourceRef: 'daily',
      title: `Happy birthday, ${first(u.full_name)}! 🎂`, body: `Leave ${first(u.full_name)} a wish below.` })) n += 1;
  }
  return n;
}

async function anniversaries(c, cfg, today) {
  if (!cfg.enabled) return 0;
  const { rows } = await c.query(
    `SELECT id, full_name, ($2::int - extract(year FROM joined_on))::int AS years FROM users
      WHERE is_active AND joined_on IS NOT NULL AND to_char(joined_on, 'MM-DD') = $1 AND extract(year FROM joined_on) < $2`,
    [today.slice(5), Number(today.slice(0, 4))]);
  let n = 0;
  for (const u of rows) {
    if (await record(c, { key: `work_anniversary:${u.id}:${today.slice(0, 4)}`, rule: 'work_anniversary', userId: u.id, sourceRef: 'daily',
      title: `${u.full_name} completes ${u.years} year${u.years > 1 ? 's' : ''} at UpperCrust Wealth`,
      body: `Thank you for ${u.years > 1 ? 'all these years' : 'a great first year'}, ${first(u.full_name)}! 🎉` })) n += 1;
  }
  return n;
}

// Last month, once a loaded SIP report covers it to the end. Tied to that report, so undoing it removes the post.
async function cleanSipMonth(c, cfg, today) {
  if (!cfg.enabled) return 0;
  const month = monthStart(addDays(monthStart(today), -1));
  const end = monthEnd(month);
  const { rows: [b] } = await c.query(
    `SELECT id FROM sip_batches WHERE status = 'committed' AND period_to >= $1 ORDER BY committed_at DESC LIMIT 1`, [end]);
  if (!b) return 0;
  const { rows } = await c.query(
    `SELECT u.id, u.full_name, count(*)::int AS n
       FROM sip_txns t JOIN investors i ON i.id = t.investor_id JOIN users u ON u.id = i.owner_user_id
      WHERE t.is_sip AND t.txn_date BETWEEN $1 AND $2 AND u.is_active AND u.role IN ${SALES_IN}
      GROUP BY u.id HAVING count(*) FILTER (WHERE t.status = 'cancelled') = 0 AND count(*) >= $3`, [month, end, cfg.steps[0]]);
  const label = new Date(`${month}T00:00:00Z`).toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' });
  let n = 0;
  for (const u of rows) {
    if (await record(c, { key: `clean_sip_month:${u.id}:${month}`, rule: 'clean_sip_month', userId: u.id, sourceRef: `sip:${b.id}`,
      title: `All ${u.n} of ${u.full_name}’s SIP instalments went through in ${label}`, body: 'Not a single bounce. Great follow-up! 👏' })) n += 1;
  }
  return n;
}

async function reviewsDone(c, cfg, today) {
  if (!cfg.enabled) return 0;
  const q = fyQuarter(today);
  const { rows } = await c.query(
    `SELECT u.id, u.full_name, count(i.id)::int AS clients
       FROM users u JOIN investors i ON i.owner_user_id = u.id AND i.in_latest_feed AND i.total_aum > 0
      WHERE u.is_active AND u.role IN ${SALES_IN}
      GROUP BY u.id
     HAVING count(i.id) >= $2
        AND count(i.id) FILTER (WHERE NOT EXISTS (SELECT 1 FROM review_coverage rc WHERE rc.investor_id = i.id AND rc.quarter = $1)) = 0`,
    [q.code, cfg.steps[0]]);
  let n = 0;
  for (const u of rows) {
    if (await record(c, { key: `reviews_done:${u.id}:${q.code}`, rule: 'reviews_done', userId: u.id, sourceRef: 'daily',
      title: `${u.full_name} met every client this quarter`, body: `All ${u.clients} quarterly reviews done for ${q.label}. 🙌` })) n += 1;
  }
  return n;
}

async function run(today = todayIST()) {
  return db.tx(async (c) => {
    const S = await effective(c);
    return {
      birthdays: await birthdays(c, S.birthday, today),
      anniversaries: await anniversaries(c, S.work_anniversary, today),
      targets: await targets.check(c, { cfg: S.target_hit, asOn: today, sourceRef: 'daily' }),
      cleanSipMonth: await cleanSipMonth(c, S.clean_sip_month, today),
      reviewsDone: await reviewsDone(c, S.reviews_done, today),
    };
  });
}

module.exports = { run };
