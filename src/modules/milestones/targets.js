'use strict';
// Monthly target hit: an RM reaches 100% of a target. One post per person per month listing what they hit;
// each target is recorded on its own so it is never posted twice.
const metrics = require('../metrics/service');
const { record } = require('./post');
const { monthStart, monthEnd } = require('../../lib/dates');

const monthName = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' });

async function check(c, { cfg, asOn, sourceRef }) {
  if (!cfg.enabled) return 0;
  const period = monthStart(asOn);
  const { rows: targets } = await c.query(
    `SELECT t.user_id, t.metric, t.target_value, u.full_name FROM targets t JOIN users u ON u.id = t.user_id
      WHERE t.period_start = $1 AND t.target_value > 0 AND u.is_active`, [period]);
  if (!targets.length) return 0;
  const ids = [...new Set(targets.map((t) => t.user_id))];
  const to = asOn < monthEnd(period) ? asOn : monthEnd(period);
  const { values } = await metrics.compute(ids, period, to);
  let n = 0;
  for (const uid of ids) {
    const mine = targets.filter((t) => t.user_id === uid);
    const hit = mine.filter((t) => (values[uid]?.[t.metric] ?? null) !== null && values[uid][t.metric] >= Number(t.target_value));
    if (!hit.length) continue;
    const keys = hit.map((t) => `target_hit:${uid}:${period}:${t.metric}`);
    const { rows: done } = await c.query('SELECT key FROM milestones_hit WHERE key = ANY($1)', [keys]);
    const fresh = hit.filter((t, i) => !done.some((d) => d.key === keys[i]));
    if (!fresh.length) continue;
    const labels = fresh.map((t) => metrics.METRICS[t.metric].label.replace(/\s*\(.*\)$/, ''));
    const name = mine[0].full_name;
    const all = hit.length === mine.length;
    const title = fresh.length === 1 ? `${name} hit the ${monthName(period)} target for ${labels[0]} 🎯`
      : `${name} hit ${fresh.length} ${monthName(period)} targets 🎯`;
    const body = [fresh.length > 1 ? labels.join(' · ') : null, all ? 'Every target for the month is done.' : null].filter(Boolean).join('\n') || null;
    const freshKeys = fresh.map((t) => `target_hit:${uid}:${period}:${t.metric}`);
    if (await record(c, { key: freshKeys[0], rule: 'target_hit', userId: uid, title, body, sourceRef, also: freshKeys.slice(1) })) n += 1;
  }
  return n;
}

module.exports = { check, monthName };
