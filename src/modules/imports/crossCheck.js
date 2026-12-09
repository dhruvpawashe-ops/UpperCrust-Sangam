'use strict';
// Once the Investor List is the master, a Business Insight upload is used only to cross-check it:
// every client and every RM total in the Business Insight report is compared with what Sangam holds.
// Nothing is written to the client book. SIP amounts should match exactly; AUM can move with the market
// when the two reports are from different dates, so it is compared with a small tolerance.
const db = require('../../db/pool');
const { norm } = require('../../lib/text');

const AUM_TOLERANCE = 0.02; // 2% — market movement between report dates
const close = (a, b, tol) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * tol);

async function crossCheck(rows, asOn) {
  const { rows: book } = await db.query(
    `SELECT i.base_key, i.rm_code, i.name, i.mf_aum, i.live_sip, i.owner_user_id, coalesce(u.full_name, 'No RM') AS rm_name,
            b.as_on_date AS book_date
       FROM investors i LEFT JOIN users u ON u.id = i.owner_user_id
       LEFT JOIN import_batches b ON b.id = i.last_seen_batch
      WHERE i.in_latest_feed`);
  const byKey = new Map();
  for (const r of book) { if (!byKey.has(r.base_key)) byKey.set(r.base_key, []); byKey.get(r.base_key).push(r); }

  const perRm = new Map(); const clients = [];
  const rmRow = (name) => {
    if (!perRm.has(name)) perRm.set(name, { rm: name, reportClients: 0, sangamClients: 0, reportAum: 0, sangamAum: 0, reportSip: 0, sangamSip: 0, issues: 0 });
    return perRm.get(name);
  };
  let matched = 0; let missing = 0; let sipDiff = 0; let aumDiff = 0; let rmDiff = 0;
  for (const r of rows) {
    const cands = byKey.get(r.base_key) || [];
    // Several people can share name and family: pick the closest by AUM.
    const m = cands.sort((a, b) => Math.abs(a.mf_aum - r.mf_aum) - Math.abs(b.mf_aum - r.mf_aum))[0];
    if (!m) {
      missing += 1;
      if (r.mf_aum > 0) clients.push({ name: r.name, rm: r.rm_code, issue: 'Not in the Investor List', report: r.mf_aum, sangam: null, field: 'AUM' });
      continue;
    }
    matched += 1;
    const agg = rmRow(m.rm_name);
    agg.reportClients += r.mf_aum > 0 ? 1 : 0; agg.reportAum += r.mf_aum; agg.reportSip += r.live_sip;
    const issues = [];
    if (!close(Number(m.live_sip), r.live_sip, 0)) { sipDiff += 1; issues.push({ field: 'Live SIP', report: r.live_sip, sangam: Number(m.live_sip) }); }
    if (!close(Number(m.mf_aum), r.mf_aum, AUM_TOLERANCE)) { aumDiff += 1; issues.push({ field: 'AUM', report: r.mf_aum, sangam: Number(m.mf_aum) }); }
    if (norm(r.rm_code) !== m.rm_code) { rmDiff += 1; issues.push({ field: 'RM', report: r.rm_code, sangam: m.rm_name }); }
    if (issues.length) agg.issues += 1;
    issues.forEach((x) => clients.push({ name: r.name, rm: m.rm_name, issue: `${x.field} differs`, ...x }));
  }
  for (const r of book) {
    const agg = rmRow(r.rm_name);
    agg.sangamClients += Number(r.mf_aum) > 0 ? 1 : 0; agg.sangamAum += Number(r.mf_aum); agg.sangamSip += Number(r.live_sip);
  }
  const bookDate = book[0]?.book_date || null;
  const priority = { RM: 0, 'Live SIP': 1, AUM: 2 };
  clients.sort((a, b) => (priority[a.field] ?? 3) - (priority[b.field] ?? 3) || Math.abs((b.report || 0) - (b.sangam || 0)) - Math.abs((a.report || 0) - (a.sangam || 0)));
  return {
    report: 'business_insight_check', asOn, bookDate, rows: rows.length, matched, missing, sipDiff, aumDiff, rmDiff,
    allClear: !sipDiff && !rmDiff && !clients.some((c) => c.issue === 'Not in the Investor List'),
    perRm: [...perRm.values()].filter((r) => r.reportClients || r.sangamClients).sort((a, b) => b.sangamAum - a.sangamAum),
    clients: clients.slice(0, 300), clientIssues: clients.length,
  };
}

module.exports = { crossCheck };
