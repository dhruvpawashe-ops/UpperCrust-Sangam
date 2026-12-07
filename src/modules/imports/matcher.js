'use strict';
// Matches report rows to existing investors. NJ's report has no PAN, so identity is
// name + group. When several investors share both, each row/candidate pair gets a cost from:
// implied "started with NJ" date, closeness of net investment and AUM, and same RM code —
// then pairs are assigned cheapest-first. Week-to-week drift is small next to the gap between people.
const { addDays } = require('../../lib/dates');

const DAY = 86_400_000;
const impliedStart = (asOn, ageYears) =>
  (ageYears === null || ageYears === undefined ? null : addDays(asOn, -Math.round(ageYears * 365.25)));
const dayDiff = (a, b) => (a && b ? Math.abs(new Date(a) - new Date(b)) / DAY : 60);
const rel = (a, b) => Math.abs((a || 0) - (b || 0)) / Math.max(Math.abs(a || 0), Math.abs(b || 0), 1000);

function cost(row, start, cand) {
  return Math.min(dayDiff(start, cand.nj_start_date), 60) / 30
    + rel(row.net_investment, cand.net_investment)
    + rel(row.mf_aum, cand.mf_aum)
    + (cand.rm_code === row.rm_key ? 0 : 1);
}

function match(rows, existing, asOn, usedIdentKeys) {
  const used = new Set(usedIdentKeys);
  const byKey = new Map();
  for (const r of rows) {
    if (!byKey.has(r.base_key)) byKey.set(r.base_key, []);
    byKey.get(r.base_key).push(r);
  }
  const candByKey = new Map();
  for (const e of existing) {
    if (!candByKey.has(e.base_key)) candByKey.set(e.base_key, []);
    candByKey.get(e.base_key).push(e);
  }

  const out = [];
  for (const [key, group] of byKey) {
    const cands = candByKey.get(key) || [];
    const withStart = group.map((r) => ({ r, start: impliedStart(asOn, r.nj_age_years) }));

    const pairs = [];
    withStart.forEach((w, ri) => cands.forEach((c, ci) => pairs.push({ ri, ci, d: cost(w.r, w.start, c) })));
    pairs.sort((a, b) => a.d - b.d);
    const rowTaken = new Set(); const candTaken = new Set(); const assigned = new Map();
    for (const p of pairs) {
      if (rowTaken.has(p.ri) || candTaken.has(p.ci)) continue;
      rowTaken.add(p.ri); candTaken.add(p.ci); assigned.set(p.ri, cands[p.ci]);
    }

    withStart.forEach((w, ri) => {
      const cand = assigned.get(ri);
      if (cand) { out.push({ row: w.r, investorId: cand.id, identKey: cand.ident_key, njStart: w.start }); return; }
      let ident = key; let n = 2;
      while (used.has(ident)) ident = `${key}#${n++}`;
      used.add(ident);
      out.push({ row: w.r, investorId: null, identKey: ident, njStart: w.start });
    });
  }
  return out;
}

module.exports = { match, impliedStart };
