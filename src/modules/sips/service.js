'use strict';
const { SALES_IN } = require('../../middleware/rbac');
// SIP intelligence: the SIP book from the Investor List, and every instalment (paid or bounced) from the monthly
// SIP report. Everything is scoped like the rest of Sangam: an RM sees their own clients, leaders see their teams.
const db = require('../../db/pool');
const crypto = require('../../lib/crypto');
const S = require('../../config/sips');
const { ownerScope } = require('../insights/scope');
const { assertInvestorAccess } = require('../investors/access');
const { todayIST, addDays, monthEnd } = require('../../lib/dates');

const n = (v) => Number(v) || 0;
const mobile = (enc) => { try { return enc ? crypto.decrypt(enc) : null; } catch { return null; } };

// The bounce window: the last 30 days up to the newest date any loaded SIP report covers. A rolling window, so a
// daily upload of just yesterday adds to what is shown rather than replacing it (see recovery.WINDOW_SQL).
async function latestPeriod() {
  const { rows: [b] } = await db.query(`SELECT ${require('./recovery').WINDOW_SQL}`);
  return b?.t ? { from: b.f, to: b.t } : null;
}

// Month to show: the one asked for (YYYY-MM), else the latest report's period.
async function period(month) {
  if (month) return { from: `${month}-01`, to: monthEnd(`${month}-01`) };
  return latestPeriod();
}

async function overview(user, { userId, month }) {
  const params = [];
  const scope = ownerScope(user, userId || null, params);
  const [{ rows: [book] }, per] = await Promise.all([
    db.query(
      `SELECT count(*) FILTER (WHERE i.live_sip > 0)::int AS sip_clients, coalesce(sum(i.live_sip), 0) AS live_sip,
              coalesce(sum(i.live_sip_count), 0)::int AS sip_count, coalesce(sum(i.sip_aum), 0) AS sip_aum,
              coalesce(sum(i.mf_aum), 0) AS mf_aum, coalesce(sum(i.gold_sip), 0) AS gold_sip, coalesce(sum(i.elss_sip), 0) AS elss_sip,
              coalesce(sum(i.topup_sip), 0) AS topup_sip, coalesce(sum(i.sip_change_2y), 0) AS change_2y,
              coalesce(sum(i.sip_gross_fy), 0) AS gross_fy, coalesce(sum(i.sip_closed_fy), 0) AS closed_fy,
              coalesce(sum(i.sip_gross_cy), 0) AS gross_cy, coalesce(sum(i.sip_closed_cy), 0) AS closed_cy,
              count(*) FILTER (WHERE i.sip_closed_fy > 0)::int AS closed_clients_fy,
              count(*) FILTER (WHERE i.mf_aum > 0 AND i.live_sip <= 0)::int AS no_sip_clients,
              coalesce(sum(i.swp_amount), 0) AS swp_amount, count(*) FILTER (WHERE i.swp_count > 0)::int AS swp_clients,
              bool_or(i.live_sip_count IS NOT NULL) AS has_list
         FROM investors i WHERE i.in_latest_feed AND ${scope}`, params),
    period(month),
  ]);
  const out = { book, period: per, settings: { actions: S.actions } };
  if (!per) return out;
  const p2 = [...params, per.from, per.to];
  const tw = `t.txn_date BETWEEN $${params.length + 1} AND $${params.length + 2} AND t.is_sip`;
  const [debits, reasons, banks, days, trend] = await Promise.all([
    db.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE t.status = 'cancelled')::int AS bounced,
                     coalesce(sum(t.amount), 0) AS amount, coalesce(sum(t.amount) FILTER (WHERE t.status = 'cancelled'), 0) AS bounced_amount,
                     count(DISTINCT t.investor_id) FILTER (WHERE t.status = 'cancelled')::int AS bounced_clients,
                     count(*) FILTER (WHERE t.status = 'recovered')::int AS paid_later,
                     count(DISTINCT t.investor_id) FILTER (WHERE t.status = 'cancelled' AND EXISTS (
                       SELECT 1 FROM opportunities o WHERE o.investor_id = t.investor_id AND o.type = 'SIP_BOUNCE'
                          AND o.status IN ('open','in_progress')))::int AS open_clients
                FROM sip_txns t JOIN investors i ON i.id = t.investor_id WHERE ${tw} AND ${scope}`, p2),
    db.query(`SELECT t.reason_group AS name, count(*)::int AS n, sum(t.amount) AS amount FROM sip_txns t JOIN investors i ON i.id = t.investor_id
               WHERE ${tw} AND t.status = 'cancelled' AND ${scope} GROUP BY 1 ORDER BY 2 DESC`, p2),
    db.query(`SELECT coalesce(t.bank, 'Unknown') AS name, count(*)::int AS total, count(*) FILTER (WHERE t.status = 'cancelled')::int AS bounced
                FROM sip_txns t JOIN investors i ON i.id = t.investor_id WHERE ${tw} AND ${scope}
               GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, p2),
    db.query(`SELECT extract(day FROM t.txn_date)::int AS d, count(*)::int AS total, sum(t.amount) AS amount,
                     count(*) FILTER (WHERE t.status = 'cancelled')::int AS bounced
                FROM sip_txns t JOIN investors i ON i.id = t.investor_id WHERE ${tw} AND ${scope} GROUP BY 1 ORDER BY 1`, p2),
    db.query(`SELECT to_char(date_trunc('month', t.txn_date), 'YYYY-MM') AS m, count(*)::int AS total,
                     count(*) FILTER (WHERE t.status = 'cancelled')::int AS bounced, sum(t.amount) AS amount
                FROM sip_txns t JOIN investors i ON i.id = t.investor_id WHERE t.is_sip AND ${scope}
               GROUP BY 1 ORDER BY 1 DESC LIMIT 12`, params),
  ]);
  return { ...out, debits: debits.rows[0], reasons: reasons.rows, banks: banks.rows, days: days.rows, trend: trend.rows.reverse() };
}

// Bounced instalments, one line per client, with the open follow-up action.
async function bounces(user, { userId, month }) {
  const per = await period(month);
  if (!per) return { period: null, rows: [] };
  const params = [];
  const scope = ownerScope(user, userId || null, params);
  params.push(per.from, per.to);
  const { rows } = await db.query(
    `SELECT i.id, i.name, i.tier, i.mobile_enc, u.full_name AS rm_name, i.live_sip,
            sum(t.amount) AS amount, count(*)::int AS instalments, string_agg(DISTINCT t.scheme, ', ') AS schemes,
            mode() WITHIN GROUP (ORDER BY t.reason_group) AS reason_group, max(t.reason) AS reason,
            (SELECT json_agg(json_build_object('scheme', f.scheme, 'amount', f.amount) ORDER BY f.amount DESC)
               FROM (SELECT x.scheme, sum(x.amount) AS amount FROM sip_txns x
                      WHERE x.investor_id = i.id AND x.is_sip AND x.status = 'cancelled'
                        AND x.txn_date BETWEEN $${params.length - 1} AND $${params.length} GROUP BY x.scheme) f) AS funds,
            max(t.bank) AS bank, max(t.txn_date) AS last_date, max(t.payment_mode) AS mode,
            (SELECT count(DISTINCT date_trunc('month', x.txn_date))::int FROM sip_txns x
              WHERE x.investor_id = i.id AND x.is_sip AND x.status = 'cancelled') AS months,
            (SELECT json_build_object('id', o.id, 'status', o.status, 'reason', o.closed_reason, 'system', o.system_closed) FROM opportunities o
              WHERE o.investor_id = i.id AND o.type = 'SIP_BOUNCE' ORDER BY o.created_at DESC LIMIT 1) AS action
       FROM sip_txns t JOIN investors i ON i.id = t.investor_id LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE t.is_sip AND t.status = 'cancelled' AND t.txn_date BETWEEN $${params.length - 1} AND $${params.length} AND ${scope}
      GROUP BY i.id, u.full_name ORDER BY months DESC, sum(t.amount) DESC`, params);
  return { period: per, settings: { actions: S.actions },
    rows: rows.map(({ mobile_enc: m, ...r }) => ({ ...r, mobile: mobile(m), step: (S.actions[r.reason_group] || S.actions.Other).step,
      who: (S.actions[r.reason_group] || S.actions.Other).who })) };
}

// Clients whose SIPs were closed or terminated this financial year (from the Investor List).
async function closed(user, { userId }) {
  const params = [];
  const scope = ownerScope(user, userId || null, params);
  const { rows } = await db.query(
    `SELECT i.id, i.name, i.tier, i.mobile_enc, u.full_name AS rm_name, i.sip_closed_fy, i.sip_closed_cy, i.sip_gross_fy,
            i.live_sip, i.live_sip_count, i.sip_change_2y, i.latest_sip_date, i.mf_aum
       FROM investors i LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE i.in_latest_feed AND ${scope} AND (i.sip_closed_fy > 0 OR i.sip_closed_cy > 0)
      ORDER BY i.sip_closed_fy DESC NULLS LAST, i.sip_closed_cy DESC LIMIT 500`, params);
  return rows.map(({ mobile_enc: m, ...r }) => ({ ...r, mobile: mobile(m), lost: n(r.live_sip) <= 0 }));
}

// Debits due in the next few days, from each SIP's date in the latest report. Clients who bounced before are flagged.
async function calendar(user, { userId, days = S.calendarDays }) {
  const params = [];
  const scope = ownerScope(user, userId || null, params);
  const { rows } = await db.query(
    `WITH last AS (
       SELECT DISTINCT ON (t.investor_id, t.scheme) t.investor_id, t.scheme, t.amount, t.txn_date, t.bank, t.payment_mode, t.status
         FROM sip_txns t WHERE t.is_sip AND coalesce(t.frequency, 'Monthly') = 'Monthly'
        ORDER BY t.investor_id, t.scheme, t.txn_date DESC)
     SELECT i.id, i.name, i.tier, i.mobile_enc, u.full_name AS rm_name, l.scheme, l.amount, l.bank, l.payment_mode,
            extract(day FROM l.txn_date)::int AS day, l.status AS last_status,
            EXISTS (SELECT 1 FROM sip_txns x WHERE x.investor_id = i.id AND x.is_sip AND x.status = 'cancelled') AS bounced_before
       FROM last l JOIN investors i ON i.id = l.investor_id LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE i.in_latest_feed AND ${scope}`, params);
  const today = todayIST();
  const ahead = Array.from({ length: days }, (_, k) => addDays(today, k + 1));
  const out = [];
  for (const r of rows) {
    const date = ahead.find((d) => {
      const dim = new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
      return Number(d.slice(8)) === Math.min(r.day, dim);
    });
    if (date) { const { mobile_enc: m, ...rest } = r; out.push({ ...rest, mobile: mobile(m), date }); }
  }
  out.sort((a, b) => (a.date === b.date ? Number(b.bounced_before) - Number(a.bounced_before) || n(b.amount) - n(a.amount) : a.date < b.date ? -1 : 1));
  return { days, rows: out };
}

// SIP standing of every RM (leaders), on the same numbers RMs see.
async function byRm(user, { month }) {
  const per = await period(month);
  const { rows } = await db.query(
    `WITH r AS (SELECT u.id, u.full_name FROM users u WHERE u.is_active AND u.role IN ${SALES_IN}),
     b AS (SELECT i.owner_user_id AS id, count(*) FILTER (WHERE i.live_sip > 0)::int AS sip_clients, sum(i.live_sip) AS live_sip,
                  sum(i.live_sip_count)::int AS sip_count, sum(i.sip_gross_fy) AS gross_fy, sum(i.sip_closed_fy) AS closed_fy,
                  sum(i.sip_change_2y) AS change_2y, sum(i.sip_aum) AS sip_aum, sum(i.mf_aum) AS mf_aum
             FROM investors i WHERE i.in_latest_feed GROUP BY 1),
     d AS (SELECT i.owner_user_id AS id, count(*)::int AS debits, count(*) FILTER (WHERE t.status = 'cancelled')::int AS bounced
             FROM sip_txns t JOIN investors i ON i.id = t.investor_id
            WHERE t.is_sip AND ($1::date IS NULL OR t.txn_date BETWEEN $1 AND $2) GROUP BY 1)
     SELECT r.id, r.full_name, coalesce(b.sip_clients, 0) AS sip_clients, coalesce(b.live_sip, 0) AS live_sip, coalesce(b.sip_count, 0) AS sip_count,
            coalesce(b.gross_fy, 0) AS gross_fy, coalesce(b.closed_fy, 0) AS closed_fy, coalesce(b.gross_fy, 0) - coalesce(b.closed_fy, 0) AS net_fy,
            coalesce(b.change_2y, 0) AS change_2y, coalesce(d.debits, 0) AS debits, coalesce(d.bounced, 0) AS bounced,
            CASE WHEN d.debits > 0 THEN round(100.0 * d.bounced / d.debits, 2) END AS bounce_rate,
            CASE WHEN b.mf_aum > 0 THEN round(100 * b.sip_aum / b.mf_aum, 1) END AS sip_share
       FROM r LEFT JOIN b ON b.id = r.id LEFT JOIN d ON d.id = r.id
      ORDER BY coalesce(b.live_sip, 0) DESC`, [per?.from || null, per?.to || null]);
  void user;
  return { period: per, rows };
}

// Every instalment of one client (the SIPs tab on their page).
async function forInvestor(user, id) {
  await assertInvestorAccess(user, id);
  const { rows } = await db.query(
    `SELECT txn_date, exec_date, trxn_type, scheme, frequency, amount, bank, payment_mode, status, reason, reason_group
       FROM sip_txns WHERE investor_id = $1 ORDER BY txn_date DESC, scheme LIMIT 500`, [id]);
  return rows;
}

module.exports = { overview, bounces, closed, calendar, byRm, forInvestor };
