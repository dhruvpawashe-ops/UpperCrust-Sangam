'use strict';
// Which client each transaction belongs to. This report has no UCC or PAN, so: the investor's name when exactly one
// current client has it; if several do, the one in the same NJ group (family). The RM is the client's RM, or, for a
// transaction we can't place, whoever the NJ Partner/Employee code is mapped to.
const { norm } = require('../../lib/text');

async function matchClients(c, rows) {
  const names = [...new Set(rows.map((r) => norm(r.investor_name)))];
  const { rows: cands } = await c.query(
    `SELECT lower(i.name) AS n, i.id, i.owner_user_id, lower(coalesce(h.name, '')) AS g
       FROM investors i LEFT JOIN households h ON h.id = i.household_id
      WHERE i.in_latest_feed AND lower(i.name) = ANY($1)`, [names]);
  const byName = new Map();
  for (const x of cands) byName.set(x.n, [...(byName.get(x.n) || []), x]);
  const codes = [...new Set(rows.map((r) => norm(r.partner)).filter(Boolean))];
  const { rows: map } = await c.query('SELECT code, user_id FROM rm_codes WHERE code = ANY($1) AND user_id IS NOT NULL', [codes]);
  const rmOf = new Map(map.map((m) => [m.code, m.user_id]));
  return rows.map((r) => {
    const xs = byName.get(norm(r.investor_name)) || [];
    const hit = xs.length === 1 ? xs[0] : xs.find((x) => r.group_name && x.g === norm(r.group_name).replace(/-\d+$/, ''))
      || xs.find((x) => r.group_name && x.g === norm(r.group_name));
    return { ...r, investor_id: hit?.id || null, owner_user_id: hit?.owner_user_id || rmOf.get(norm(r.partner)) || null, matched: !!hit };
  });
}

module.exports = { matchClients };
