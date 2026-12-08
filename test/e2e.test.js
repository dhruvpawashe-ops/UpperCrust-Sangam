'use strict';
// End-to-end test against a real Postgres and the real NJ report.
// Run: TEST_DATABASE_URL=postgres://... TEST_NJ_FILE=/path/report.xls npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const XLSX = require('xlsx');

const DB_URL = process.env.TEST_DATABASE_URL;
const NJ_FILE = process.env.TEST_NJ_FILE;
const skip = !DB_URL || !NJ_FILE ? 'set TEST_DATABASE_URL and TEST_NJ_FILE' : false;

Object.assign(process.env, {
  DATABASE_URL: DB_URL || 'postgres://x', DATABASE_SSL: 'false', JWT_SECRET: 'x'.repeat(40),
  FIELD_ENCRYPTION_KEY: 'ab'.repeat(32), RUN_JOBS: 'false', NODE_ENV: 'test',
});

const config = require('../src/config/env');
const db = require('../src/db/pool');
const { migrate } = require('../src/db/migrate');
const crypto = require('../src/lib/crypto');
const pw = require('../src/modules/auth/password');

let server; let base;
const tokens = {};
const users = {};

async function call(who, method, path, body, { raw } = {}) {
  const headers = { };
  if (tokens[who]) headers.Authorization = `Bearer ${tokens[who]}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`${base}${path}`, { method, headers, body: payload });
  const json = await res.json().catch(() => null);
  if (raw) return { status: res.status, body: json };
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

function upload(who, buffer, name) {
  const fd = new FormData();
  fd.append('file', new Blob([buffer]), name);
  return call(who, 'POST', '/api/imports', fd, { raw: true });
}

// Build a "next week" report from the real one: new date, one SIP stopped, one redemption, totals fixed.
function nextWeekReport(buf) {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const g = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const swap = (v) => (typeof v === 'string' ? v.replace('02-12-2026', '09-12-2026') : v);
  for (let r = 0; r < 4; r++) g[r] = g[r].map(swap);
  const hdr = g[3];
  const col = (label) => hdr.findIndex((h) => h && String(h).replace(/\s/g, '') === label.replace(/\s/g, ''));
  const SIP = col('Live SIP Amount(₹)'); const NETINV = col('MF Net Investment(₹)');
  const MF = col('Total MF AUM(₹)'); const TOT = col('Total AUM - MF + PMS (₹)'); const EQ = col('Equity AUM(₹)');
  const data = g.slice(4).filter((r) => Number.isInteger(r[0]));
  const sipRow = data.find((r) => r[SIP] >= 10000);
  const redRow = data.find((r) => r !== sipRow && r[MF] >= 20_00_000 && r[EQ] >= 10_00_000);
  const changes = { sipStopped: { name: sipRow[3], amount: sipRow[SIP] }, redemption: { name: redRow[3] } };
  sipRow[SIP] = 0;
  redRow[NETINV] -= 5_00_000; redRow[MF] -= 5_00_000; redRow[TOT] -= 5_00_000; redRow[EQ] -= 5_00_000;
  const totalIdx = g.findIndex((r) => r[0] === 'Total');
  for (const ti of [totalIdx, totalIdx + 1]) {
    for (const c of [SIP, NETINV, MF, TOT, EQ]) {
      g[ti][c] = data.reduce((s, r) => s + (Number(r[c]) || 0), 0).toLocaleString('en-US');
    }
  }
  const out = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(out, XLSX.utils.aoa_to_sheet(g), 'Sheet1');
  return { buffer: XLSX.write(out, { type: 'buffer', bookType: 'xlsx' }), changes };
}

before(async () => {
  if (skip) return;
  const cfg = config.load();
  const pool = db.init(cfg);
  crypto.init(cfg.encKey);
  require('../src/middleware/auth').init(cfg);
  require('../src/modules/auth/service').init(cfg);
  await pool.query('DROP SCHEMA IF EXISTS sangam CASCADE');
  await migrate(pool, () => {});
  await pool.query(
    `INSERT INTO users (username, full_name, role, password_hash) VALUES ('admin','Admin','admin',$1)`,
    [await pw.hash('TempPass123')]);
  const app = require('../src/app').createApp(cfg);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) server.close();
  await db.close();
});

test('auth: temp password must be changed; lockout and bad creds', { skip }, async () => {
  const bad = await call(null, 'POST', '/api/auth/login', { username: 'admin', password: 'wrong' }, { raw: true });
  assert.equal(bad.status, 401);
  const r = await call(null, 'POST', '/api/auth/login', { username: 'ADMIN', password: 'TempPass123' });
  assert.equal(r.user.mustChangePassword, true);
  tokens.admin = r.token;
  const blocked = await call('admin', 'GET', '/api/org/users', undefined, { raw: true });
  assert.equal(blocked.status, 403);
  const ch = await call('admin', 'POST', '/api/auth/change-password', { currentPassword: 'TempPass123', newPassword: 'NewStrongPass9' });
  const old = await call('admin', 'GET', '/api/auth/me', undefined, { raw: true });
  assert.equal(old.status, 401, 'old token must die after password change');
  tokens.admin = ch.token;
  assert.equal((await call('admin', 'GET', '/api/auth/me')).user.role, 'admin');
});

test('org: create branch and team', { skip }, async () => {
  const br = await call('admin', 'POST', '/api/org/branches', { name: 'Vadodara HO', city: 'Vadodara' });
  const mk = async (key, role, extra = {}) => {
    const u = await call('admin', 'POST', '/api/org/users', { username: key, fullName: key, role, tempPassword: 'Welcome12345', branchId: br.id, ...extra });
    users[key] = u;
    const l = await call(null, 'POST', '/api/auth/login', { username: key, password: 'Welcome12345' });
    tokens[key] = l.token;
    tokens[key] = (await call(key, 'POST', '/api/auth/change-password', { currentPassword: 'Welcome12345', newPassword: `${key}Pass12345` })).token;
  };
  await mk('bmgr', 'branch_manager');
  await mk('manoj', 'rm', { managerId: users.bmgr.id });
  await mk('dhaval', 'rm', { managerId: users.bmgr.id });
  await mk('opsmgr', 'ops_manager');
  await mk('ops1', 'ops_executive');
  const forbidden = await call('manoj', 'GET', '/api/org/users', undefined, { raw: true });
  assert.equal(forbidden.status, 403);
});

test('import: stage, reconcile, commit the real NJ report', { skip }, async () => {
  const buf = fs.readFileSync(NJ_FILE);
  const rmTry = await upload('manoj', buf, 'bir.xls');
  assert.equal(rmTry.status, 403, 'RM cannot import');
  const st = await upload('admin', buf, 'bir.xls');
  assert.equal(st.status, 201, JSON.stringify(st.body));
  assert.equal(st.body.status, 'validated', JSON.stringify(st.body.errors));
  assert.equal(st.body.summary.rows, 3633);
  assert.ok(st.body.summary.reconciliation.every((r) => r.ok));
  const c = await call('admin', 'POST', `/api/imports/${st.body.id}/commit`);
  assert.equal(c.investors, 3633);
  assert.equal(c.created, 3633);
  assert.ok(c.rmLinking.linked >= 15 && c.rmLinking.house === 2, `rm linking: ${JSON.stringify(c.rmLinking)}`);
  const { rows: [own] } = await db.query(
    `SELECT count(*) FILTER (WHERE owner_user_id IS NULL)::int AS house,
            count(DISTINCT owner_user_id)::int AS rms FROM sangam.investors`);
  assert.equal(own.house, 464 + 75, 'only firm and branch accounts stay unassigned');
  const { rows: monika } = await db.query(
    `SELECT DISTINCT user_id FROM sangam.rm_codes WHERE display_code IN ('Khandelwal Monika','Monika Khandelwal')`);
  assert.equal(monika.length, 1, 'name variants merge into one RM');
  const { rows: [s] } = await db.query('SELECT sum(total_aum) AS aum, sum(live_sip) AS sip, count(*)::int AS n FROM sangam.investors WHERE in_latest_feed');
  assert.equal(Math.round(s.aum), 4521778949);
  assert.equal(Math.round(s.sip), 43465429);
  assert.ok(c.opportunities.created > 500, `opportunities created: ${JSON.stringify(c.opportunities)}`);

  const again = await upload('admin', buf, 'bir.xls');
  assert.equal(again.status, 409, 'same file twice must be refused');
});

test('org: map NJ codes → RMs moves ownership', { skip }, async () => {
  const codes = await call('admin', 'GET', '/api/org/rm-codes');
  const find = (s) => codes.find((c) => c.display_code.toLowerCase().includes(s));
  const m = await call('admin', 'PUT', `/api/org/rm-codes/${encodeURIComponent(find('manoj').code)}`, { userId: users.manoj.id });
  assert.equal(m.investorsMoved, 510);
  await call('admin', 'PUT', `/api/org/rm-codes/${encodeURIComponent(find('dhaval').code)}`, { userId: users.dhaval.id });
});

test('rbac: RM sees only own book; cross-RM access is 404', { skip }, async () => {
  const mine = await call('manoj', 'GET', '/api/investors?pageSize=5');
  assert.equal(mine.total, 510);
  const theirs = await call('dhaval', 'GET', '/api/investors?pageSize=1');
  const peek = await call('manoj', 'GET', `/api/investors/${theirs.rows[0].id}`, undefined, { raw: true });
  assert.equal(peek.status, 404);
  const bm = await call('bmgr', 'GET', '/api/investors?pageSize=1');
  assert.equal(bm.total, 510 + 947, 'branch manager sees the branch');
  const ops = await call('ops1', 'GET', '/api/investors?pageSize=1');
  assert.equal(ops.total, 3633, 'ops sees everyone (service)');
  const opp = await call('manoj', 'GET', '/api/opportunities?pageSize=500');
  const ids = new Set(mine.rows.map((r) => r.id));
  assert.ok(opp.total > 0);
  const anyForeign = await db.query(
    `SELECT count(*)::int AS n FROM sangam.opportunities o JOIN sangam.investors i ON i.id = o.investor_id
      WHERE o.owner_user_id = $1 AND i.owner_user_id <> $1`, [users.manoj.id]);
  assert.equal(anyForeign.rows[0].n, 0);
  assert.ok(ids.size > 0);
});

test('profile PII is encrypted at rest and revealed with audit', { skip }, async () => {
  const inv = (await call('manoj', 'GET', '/api/investors?pageSize=1')).rows[0];
  const r = await call('manoj', 'PATCH', `/api/investors/${inv.id}`, { mobile: '9876543210', pan: 'ABCDE1234F', riskProfile: 'growth' });
  assert.equal(r.investor.mobile, '9876543210');
  assert.equal(r.investor.pan, '••••••234F');
  const { rows: [raw] } = await db.query('SELECT mobile_enc, pan_enc FROM sangam.investors WHERE id = $1', [inv.id]);
  assert.ok(raw.mobile_enc.startsWith('v1:') && !raw.mobile_enc.includes('9876'));
  const rev = await call('manoj', 'POST', `/api/investors/${inv.id}/reveal-pan`);
  assert.equal(rev.pan, 'ABCDE1234F');
  const bad = await call('manoj', 'PATCH', `/api/investors/${inv.id}`, { pan: 'BAD', owner_user_id: users.dhaval.id }, { raw: true });
  assert.equal(bad.status, 400);
});

test('activity: review closes REVIEW_DUE and logs contact', { skip }, async () => {
  const opp = await call('manoj', 'GET', '/api/opportunities?type=REVIEW_DUE&pageSize=1');
  assert.ok(opp.rows.length, 'expected review-due items for Manoj');
  const o = opp.rows[0];
  const a = await call('manoj', 'POST', '/api/activities', { type: 'review', investorId: o.investor_id, subject: 'Quarterly review',
    outcome: 'completed', followUp: { title: 'Send rebalancing note', dueAt: new Date(Date.now() + 86400000).toISOString() } });
  assert.ok(a.followUp.id);
  const after = await call('manoj', 'GET', `/api/investors/${o.investor_id}`);
  assert.ok(after.investor.last_review_at);
  assert.equal(after.opportunities.find((x) => x.id === o.id).status, 'converted');
  const lost = await call('manoj', 'PATCH', `/api/opportunities/${(await call('manoj', 'GET', '/api/opportunities?pageSize=1')).rows[0].id}`, { status: 'lost' }, { raw: true });
  assert.equal(lost.status, 400, 'lost needs a reason');
});

test('tickets: SLA lifecycle with pause, internal notes and RM confirmation', { skip }, async () => {
  const cats = await call('manoj', 'GET', '/api/tickets/categories');
  const red = cats.find((c) => c.code === 'redemption');
  const inv = (await call('manoj', 'GET', '/api/investors?pageSize=1')).rows[0];
  const foreign = (await call('dhaval', 'GET', '/api/investors?pageSize=1')).rows[0];
  const nope = await call('manoj', 'POST', '/api/tickets', { categoryId: red.id, subject: 'x for other', investorId: foreign.id }, { raw: true });
  assert.equal(nope.status, 404, 'cannot raise for another RM\'s client');

  const t = await call('manoj', 'POST', '/api/tickets', { categoryId: red.id, subject: 'Redeem 2L for house', investorId: inv.id, amount: 200000 });
  assert.match(t.number, /^TKT-\d+$/);
  assert.equal(t.assigned_to, users.ops1.id, 'auto-assigned to ops executive');
  const hours = (new Date(t.due_at) - new Date(t.created_at)) / 3600000;
  assert.ok(Math.abs(hours - 24) < 0.01);

  const rmResolve = await call('manoj', 'POST', `/api/tickets/${t.id}/transition`, { status: 'resolved', note: 'x' }, { raw: true });
  assert.equal(rmResolve.status, 403, 'RM cannot resolve ops work');
  await call('ops1', 'POST', `/api/tickets/${t.id}/transition`, { status: 'in_progress' });
  await call('ops1', 'POST', `/api/tickets/${t.id}/comments`, { body: 'AMC portal slow', isInternal: true });
  await call('ops1', 'POST', `/api/tickets/${t.id}/transition`, { status: 'pending_client', note: 'Need signed form' });
  await db.query(`UPDATE sangam.tickets SET sla_paused_at = now() - interval '2 hours' WHERE id = $1`, [t.id]);
  await call('ops1', 'POST', `/api/tickets/${t.id}/transition`, { status: 'in_progress' });
  const mid = await call('ops1', 'GET', `/api/tickets/${t.id}`);
  assert.ok(mid.ticket.sla_paused_minutes >= 119, 'pause time recorded');
  assert.ok(new Date(mid.ticket.due_at) - new Date(t.due_at) >= 119 * 60000, 'due date pushed by pause');
  const noNote = await call('ops1', 'POST', `/api/tickets/${t.id}/transition`, { status: 'resolved' }, { raw: true });
  assert.equal(noNote.status, 400);
  await call('ops1', 'POST', `/api/tickets/${t.id}/transition`, { status: 'resolved', note: 'Redeemed, credit T+2' });
  const rmView = await call('manoj', 'GET', `/api/tickets/${t.id}`);
  assert.ok(!rmView.comments.some((c) => c.is_internal), 'RM must not see internal notes');
  await call('manoj', 'POST', `/api/tickets/${t.id}/transition`, { status: 'closed' });
  const notes = await call('manoj', 'GET', '/api/notifications');
  assert.ok(notes.items.some((n) => n.title.includes('resolved')));
  const dhavalView = await call('dhaval', 'GET', `/api/tickets/${t.id}`, undefined, { raw: true });
  assert.equal(dhavalView.status, 404);
});

test('import 2: change detection, alerts, auto-verified conversion, revert', { skip }, async () => {
  const { buffer, changes } = nextWeekReport(fs.readFileSync(NJ_FILE));
  const st = await upload('opsmgr', buffer, 'bir-next.xlsx');
  assert.equal(st.body.status, 'validated', JSON.stringify(st.body.errors));
  const c = await call('opsmgr', 'POST', `/api/imports/${st.body.id}/commit`);
  assert.equal(c.created, 0, 'no new investors — identities matched');
  assert.equal(c.updated, 3633);
  const ev = await db.query(
    `SELECT e.event_type, i.name FROM sangam.investor_events e JOIN sangam.investors i ON i.id = e.investor_id
      WHERE e.batch_id = $1`, [st.body.id]);
  assert.ok(ev.rows.some((e) => e.event_type === 'sip_stopped' && e.name === changes.sipStopped.name));
  assert.ok(ev.rows.some((e) => e.event_type === 'redemption' && e.name === changes.redemption.name));
  const alert = await db.query(
    `SELECT o.status FROM sangam.opportunities o JOIN sangam.investors i ON i.id = o.investor_id
      WHERE o.type = 'SIP_STOPPED' AND i.name = $1`, [changes.sipStopped.name]);
  assert.equal(alert.rows[0]?.status, 'open');

  const ov = await call('admin', 'GET', '/api/analytics/overview');
  assert.equal(ov.trend.length, 2);
  assert.equal(ov.asOn, '2026-12-09');

  const rmRevert = await call('opsmgr', 'POST', `/api/imports/${st.body.id}/revert`, undefined, { raw: true });
  assert.equal(rmRevert.status, 403, 'only admin can revert');
  await call('admin', 'POST', `/api/imports/${st.body.id}/revert`);
  const { rows: [s] } = await db.query('SELECT sum(total_aum) AS aum, sum(live_sip) AS sip FROM sangam.investors WHERE in_latest_feed');
  assert.equal(Math.round(s.aum), 4521778949, 'AUM restored exactly');
  assert.equal(Math.round(s.sip), 43465429, 'SIP restored exactly');
  const gone = await db.query(`SELECT status FROM sangam.opportunities WHERE type = 'SIP_STOPPED'`);
  assert.ok(gone.rows.every((r) => r.status === 'expired'));
});

test('import: tampered file is rejected by reconciliation', { skip }, async () => {
  const wb = XLSX.read(fs.readFileSync(NJ_FILE), { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const g = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  for (let r = 0; r < 4; r++) g[r] = g[r].map((v) => (typeof v === 'string' ? v.replace('02-12-2026', '16-12-2026') : v));
  g[10][16] = Number(g[10][16]) + 1000; // edit one AUM cell, leave totals
  const out = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(out, XLSX.utils.aoa_to_sheet(g), 'S');
  const st = await upload('admin', XLSX.write(out, { type: 'buffer', bookType: 'xlsx' }), 'tampered.xlsx');
  assert.equal(st.body.status, 'rejected');
  assert.ok(st.body.errors.some((e) => e.includes('Total mismatch')));
  const commit = await call('admin', 'POST', `/api/imports/${st.body.id}/commit`, undefined, { raw: true });
  assert.equal(commit.status, 409);
});

test('targets, leaderboard, ops analytics, leads, tasks, audit', { skip }, async () => {
  const month = new Date().toISOString().slice(0, 7);
  const t = await call('bmgr', 'PUT', '/api/targets', { userId: users.manoj.id, month, metric: 'interactions', targetValue: 40 });
  assert.ok(t.id);
  const nope = await call('manoj', 'PUT', '/api/targets', { userId: users.manoj.id, month, metric: 'interactions', targetValue: 1 }, { raw: true });
  assert.equal(nope.status, 403);
  const prog = await call('bmgr', 'GET', `/api/targets?month=${month}`);
  const row = prog.rows.find((r) => r.userId === users.manoj.id).metrics.find((m) => m.metric === 'interactions');
  assert.equal(row.target, 40);
  assert.ok(row.actual >= 1);

  const lb = await call('admin', 'GET', '/api/analytics/leaderboard');
  assert.ok(lb.rows.find((r) => r.id === users.manoj.id).investors === 510);
  assert.ok(lb.unassigned.investors > 0);
  assert.equal((await call('manoj', 'GET', '/api/analytics/leaderboard', undefined, { raw: true })).status, 403);
  const ops = await call('opsmgr', 'GET', '/api/analytics/ops');
  assert.equal(ops.sla.resolved, 1);

  const lead = await call('manoj', 'POST', '/api/leads', { name: 'Ramesh Patel', phone: '9898989898', source: 'referral', expectedAmount: 500000, productInterest: ['sip'] });
  assert.equal(lead.phone, '9898989898');
  const lostNoReason = await call('manoj', 'PATCH', `/api/leads/${lead.id}`, { stage: 'lost' }, { raw: true });
  assert.equal(lostNoReason.status, 400);
  assert.equal((await call('dhaval', 'GET', '/api/leads')).length, 0);

  const assignOther = await call('manoj', 'POST', '/api/tasks', { title: 'Do it', dueAt: new Date().toISOString(), assignedTo: users.dhaval.id }, { raw: true });
  assert.equal(assignOther.status, 403);
  const delegated = await call('bmgr', 'POST', '/api/tasks', { title: 'Call top 10 clients', dueAt: new Date(Date.now() - 3600e3).toISOString(), assignedTo: users.manoj.id });
  const mine = await call('manoj', 'GET', '/api/tasks?view=mine');
  assert.ok(mine.find((x) => x.id === delegated.id).overdue);

  const jobs = require('../src/jobs/tasks');
  for (const j of Object.keys(jobs)) await jobs[j]();
  const audit = await call('admin', 'GET', '/api/audit?entity=import_batch');
  assert.ok(audit.some((a) => a.action === 'import_reverted'));
});

test('quarterly reviews: questionnaire, family coverage, products, cross-sell, verification', { skip }, async () => {
  const cfg = await call('manoj', 'GET', '/api/reviews/config');
  assert.ok(cfg.questions.length >= 6 && cfg.products.length >= 10);
  const { rows: [fam] } = await db.query(
    `SELECT household_id FROM sangam.investors WHERE owner_user_id = $1 AND in_latest_feed AND total_aum > 0
      GROUP BY household_id HAVING count(*) >= 2 LIMIT 1`, [users.manoj.id]);
  const { rows: members } = await db.query('SELECT id, name FROM sangam.investors WHERE household_id = $1 ORDER BY total_aum DESC', [fam.household_id]);
  const [main, other] = members;
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const answers = { discussion: 'Reviewed portfolio, discussed daughter education', life_events: ['Child education'],
    risk_check: 'Unchanged', satisfaction: 2, fresh_money: 300000, concerns: 'Statement not received', next_steps: 'Send statement' };
  const products = cfg.products.map((p) => ({ code: p.code, holds: p.code === 'life_insurance', interested: p.code === 'health_insurance' }));
  const body = { investorId: main.id, meetingDate: today, mode: 'in_person_client', familyCovered: [other.id], answers, products,
    nextMeeting: new Date(Date.now() + 80 * 86400e3).toISOString().slice(0, 10) };

  const bad = async (b, code) => assert.equal((await call('manoj', 'POST', '/api/reviews', b, { raw: true })).status, code, JSON.stringify(b).slice(0, 80));
  await bad({ ...body, products: products.slice(1) }, 400);
  await bad({ ...body, answers: { ...answers, discussion: '' } }, 400);
  await bad({ ...body, answers: { ...answers, risk_check: 'Whatever' } }, 400);
  await bad({ ...body, meetingDate: '2099-01-01' }, 400);
  const foreign = (await call('dhaval', 'GET', '/api/investors?pageSize=1')).rows[0];
  await bad({ ...body, investorId: foreign.id, familyCovered: [] }, 404);
  await bad({ ...body, familyCovered: [foreign.id] }, 400);

  const r = await call('manoj', 'POST', '/api/reviews', body);
  assert.equal(r.covered, 2);
  assert.equal(r.raiseTicket, true);

  const cov = await call('manoj', 'GET', '/api/reviews/coverage');
  assert.ok(cov.met.some((m) => m.id === main.id) && cov.met.some((m) => m.id === other.id));
  assert.equal(cov.met.length + cov.pending.length, cov.byRm.find((x) => x.id === users.manoj.id).clients);

  const opp = await db.query(`SELECT status FROM sangam.opportunities WHERE investor_id = $1 AND type = 'XSELL_health_insurance'`, [main.id]);
  assert.equal(opp.rows[0].status, 'open');
  const sum = await call('manoj', 'GET', '/api/crosssell/summary');
  const health = sum.products.find((p) => p.code === 'health_insurance');
  assert.equal(health.missing, 1); assert.equal(health.interested, 1);
  assert.equal(sum.products.find((p) => p.code === 'life_insurance').holds, 1);
  const lst = await call('manoj', 'GET', '/api/crosssell?product=health_insurance&status=interested');
  assert.equal(lst.rows[0].id, main.id);
  const csv = await fetch(`${base}/api/crosssell/export.csv?product=health_insurance&status=missing`, { headers: { Authorization: `Bearer ${tokens.manoj}` } });
  assert.ok((await csv.text()).includes(main.name));
  assert.equal((await call('dhaval', 'GET', '/api/crosssell/summary')).products.find((p) => p.code === 'health_insurance').missing, 0);

  const mgrNotes = await call('bmgr', 'GET', '/api/notifications');
  assert.ok(mgrNotes.items.some((n) => n.title.includes('Unhappy client')), 'manager alerted');

  // Next quarter-style follow-up: client bought health cover → cross-sell converts itself.
  const p2 = products.map((p) => (p.code === 'health_insurance' ? { ...p, holds: true, interested: false } : p));
  await call('manoj', 'POST', '/api/reviews', { ...body, familyCovered: [], products: p2, nextMeeting: undefined, answers: { ...answers, satisfaction: 5, concerns: undefined } });
  const opp2 = await db.query(`SELECT status FROM sangam.opportunities WHERE investor_id = $1 AND type = 'XSELL_health_insurance'`, [main.id]);
  assert.equal(opp2.rows[0].status, 'converted');

  const v = await call('manoj', 'POST', `/api/reviews/${r.review.id}/verify`, { status: 'verified' }, { raw: true });
  assert.equal(v.status, 403, 'RM cannot verify own review');
  const noNote = await call('admin', 'POST', `/api/reviews/${r.review.id}/verify`, { status: 'flagged' }, { raw: true });
  assert.equal(noNote.status, 400);
  await call('admin', 'POST', `/api/reviews/${r.review.id}/verify`, { status: 'flagged', note: 'Client says meeting was a call' });
  assert.ok((await call('manoj', 'GET', '/api/notifications')).items.some((n) => n.title.includes('flagged')));

  const inv = await call('ops1', 'GET', `/api/investors/${other.id}`);
  assert.equal(inv.reviews.length, 1, 'family member sees the review in their history');
  assert.ok(inv.reviews[0].via_family);
  const det = await call('manoj', 'GET', `/api/reviews/${r.review.id}`);
  assert.equal(det.products.length, cfg.products.length);
  assert.equal(det.review.verification, 'flagged');

  const lb = await call('admin', 'GET', '/api/analytics/leaderboard');
  assert.equal(lb.rows.find((x) => x.id === users.manoj.id).q_met, 2);
  const jobs = require('../src/jobs/tasks');
  await jobs.quarterlyCoverageReminder();
});

test('head: contests, performance horizons, activity feed', { skip }, async () => {
  const u = await call('admin', 'POST', '/api/org/users', { username: 'headuser', fullName: 'Business Head', role: 'head', tempPassword: 'Welcome12345' });
  users.head = u;
  tokens.head = (await call(null, 'POST', '/api/auth/login', { username: 'headuser', password: 'Welcome12345' })).token;
  tokens.head = (await call('head', 'POST', '/api/auth/change-password', { currentPassword: 'Welcome12345', newPassword: 'headPass12345' })).token;

  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const monthStartStr = `${today.slice(0, 8)}01`;
  const end = new Date(Date.now() + 5.5 * 3600e3 + 20 * 86400e3).toISOString().slice(0, 10);
  assert.equal((await call('ops1', 'POST', '/api/contests', { title: 'x review race', metric: 'reviews', startDate: monthStartStr, endDate: end }, { raw: true })).status, 403);
  assert.equal((await call('head', 'POST', '/api/contests', { title: 'Cross FY sales', metric: 'net_sales', startDate: '2027-03-01', endDate: '2027-04-30' }, { raw: true })).status, 400);

  const k = await call('head', 'POST', '/api/contests', { title: 'December review race', metric: 'reviews', startDate: monthStartStr, endDate: end, targetValue: 10, prize: 'Dinner for two' });
  const sip = await call('head', 'POST', '/api/contests', { title: 'SIP sprint', metric: 'sip_gross', startDate: monthStartStr, endDate: end, participantIds: [users.manoj.id, users.dhaval.id] });

  const mine = await call('manoj', 'GET', '/api/contests');
  const race = mine.contests.find((c) => c.id === k.id);
  assert.equal(race.me.rank, 1, 'Manoj logged reviews this month so he leads');
  assert.ok(race.me.value >= 2);
  assert.ok((await call('manoj', 'GET', '/api/notifications')).items.some((n) => n.title.includes('December review race')));
  const sipBoard = await call('dhaval', 'GET', `/api/contests/${sip.id}`);
  assert.equal(sipBoard.rows.length, 2);
  assert.ok(sipBoard.rows.every((r) => r.value === null), 'SIP figures need two NJ reports in the period');
  assert.equal((await call('ops1', 'GET', `/api/contests/${k.id}`, undefined, { raw: true })).status, 404, 'non-participants cannot see');

  await call('head', 'POST', `/api/contests/${k.id}/finish`);
  const done = await call('manoj', 'GET', `/api/contests/${k.id}`);
  assert.equal(done.contest.status, 'completed');
  assert.equal(done.rows[0].id, users.manoj.id);
  assert.ok((await call('manoj', 'GET', '/api/notifications')).items.some((n) => n.body === 'You won! 🏆'));
  await call('head', 'POST', `/api/contests/${sip.id}/cancel`, { reason: 'Test' });

  const perf = await call('manoj', 'GET', '/api/performance?horizon=this_quarter');
  const reviews = perf.metrics.find((m) => m.metric === 'reviews');
  assert.ok(reviews.value >= 2 && reviews.rank === 1);
  assert.equal((await call('manoj', 'GET', `/api/performance?userId=${users.dhaval.id}`, undefined, { raw: true })).status, 403);
  const hp = await call('head', 'GET', `/api/performance?userId=${users.manoj.id}&horizon=fy_to_date`);
  assert.equal(hp.user.id, users.manoj.id);
  for (const h of ['this_month', 'last_month', 'last_quarter', 'last_30', 'last_90']) await call('head', 'GET', `/api/performance?userId=${users.manoj.id}&horizon=${h}`);
  assert.equal((await call('head', 'GET', '/api/performance?horizon=custom', undefined, { raw: true })).status, 400);

  const feed = await call('head', 'GET', '/api/head/feed?days=30');
  for (const kind of ['review', 'ticket', 'import', 'contest', 'interaction']) assert.ok(feed.counts[kind] > 0, `feed has ${kind}`);
  const byManoj = await call('head', 'GET', `/api/head/feed?days=30&userId=${users.manoj.id}`);
  assert.ok(byManoj.rows.every((r) => r.actor_id === users.manoj.id));
  assert.equal((await call('manoj', 'GET', '/api/head/feed', undefined, { raw: true })).status, 403);
  assert.ok((await call('head', 'GET', '/api/analytics/leaderboard')).rows.length >= 2);
  assert.ok((await call('head', 'GET', '/api/tickets?view=all')).length >= 1, 'head sees all tickets');
  await require('../src/jobs/tasks').closeContests();
});

test('tickets to a colleague, book insights and leaderboard', { skip }, async () => {
  const cats = await call('manoj', 'GET', '/api/tickets/categories');
  const general = cats.find((c) => c.code === 'general');
  const noOwner = await call('manoj', 'POST', '/api/tickets', { categoryId: general.id, subject: 'Need help' }, { raw: true });
  assert.equal(noOwner.status, 400, 'internal tickets need a named person');
  const t = await call('manoj', 'POST', '/api/tickets', { categoryId: general.id, subject: 'Share last quarter deck', assigneeId: users.dhaval.id });
  assert.equal(t.assigned_to, users.dhaval.id);
  const sum = await call('dhaval', 'GET', '/api/tickets/summary');
  assert.equal(sum.for_me, 1);
  assert.ok((await call('dhaval', 'GET', '/api/tickets?mine=true')).some((x) => x.id === t.id), 'assignee sees it');
  await call('dhaval', 'POST', `/api/tickets/${t.id}/transition`, { status: 'resolved', note: 'Sent on email' });
  await call('dhaval', 'POST', `/api/tickets/${t.id}/assign`, { assigneeId: users.manoj.id }, { raw: true });

  const book = await call('manoj', 'GET', '/api/insights/book');
  assert.equal(book.totals.clients, 510);
  assert.equal(book.batch.salesFy.label, 'FY 2025-26');
  assert.equal(book.monthly.months.length, 13);
  assert.equal(book.bands.aum.length, 7);
  const other = await call('manoj', 'GET', `/api/insights/book?userId=${users.dhaval.id}`, undefined, { raw: true });
  assert.equal(other.status, 403, 'RMs only see their own book');
  const lb = await call('manoj', 'GET', '/api/insights/leaderboard');
  assert.ok(lb.rows.length >= 2 && lb.rows.find((r) => r.id === users.manoj.id).clients === 510);
});

test('call lists and firm book health', { skip }, async () => {
  const counts = await call('manoj', 'GET', '/api/insights/lists');
  for (const k of ['pms', 'stepup', 'family', 'mix', 'loss']) assert.equal(typeof counts[k].n, 'number', k);
  const pms = await call('manoj', 'GET', '/api/insights/lists/pms');
  assert.equal(pms.rows.length, Math.min(counts.pms.n, 300));
  assert.ok(pms.rows.every((r) => Number(r.mf_aum) >= pms.settings.pmsMinMfAum && Number(r.total_aum) <= Number(r.mf_aum) + 1));
  assert.equal(new Set(pms.rows.map((r) => r.rm_name)).size, 1, 'RMs only get their own clients');
  const loss = await call('manoj', 'GET', '/api/insights/lists/loss');
  assert.ok(loss.rows.every((r) => Number(r.gain) < 0 || Number(r.xirr) < 0));
  assert.equal((await call('manoj', 'GET', '/api/insights/lists/nope', undefined, { raw: true })).status, 400);
  assert.equal((await call('manoj', 'GET', '/api/insights/firm', undefined, { raw: true })).status, 403, 'firm view is for leaders');
  const firm = await call('admin', 'GET', '/api/insights/firm');
  assert.ok(firm.rms.length >= 2 && firm.vintage.firm.length === 5);
  assert.equal(typeof firm.health.stale_xirr, 'number');
  if (firm.bridge) assert.ok(Array.isArray(firm.bridge.rows) && Array.isArray(firm.bridge.churn));
});

test('holdings, wealth card and book health score', { skip }, async () => {
  const { rows } = await call('manoj', 'GET', '/api/insights/lists/pms');
  const id = rows[0].id;
  const fd = await call('manoj', 'POST', `/api/holdings/investor/${id}`, { productCode: 'fixed_deposit', provider: 'Test Bank', reference: 'FD123456', invested: 1000000, currentValue: 1100000, rate: 7.5, maturityDate: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), throughUs: true, status: 'active' });
  await call('manoj', 'POST', `/api/holdings/investor/${id}`, { productCode: 'life_insurance', provider: 'Test Life', sumAssured: 10000000, premium: 20000, premiumFreq: 'yearly', throughUs: true, status: 'active' });
  await call('manoj', 'POST', `/api/holdings/investor/${id}`, { productCode: 'pms', provider: 'UpperCrust', invested: 5000000, currentValue: 5500000, throughUs: true, status: 'active' });
  const bad = await call('manoj', 'POST', `/api/holdings/investor/${id}`, { productCode: 'fixed_deposit', startDate: '2026-05-01', maturityDate: '2026-01-01' }, { raw: true });
  assert.equal(bad.status, 400, 'maturity before start is rejected');

  const card = await call('manoj', 'GET', `/api/holdings/card/investor/${id}`);
  assert.equal(card.holdings.length, 3);
  assert.equal(card.classes.find((c) => c.name === 'Fixed income').value, 1100000);
  assert.equal(card.cover.find((c) => c.name === 'Life cover').value, 10000000);
  assert.ok(Math.abs(card.wealth - (card.mf.value + 1100000 + 5500000)) < 1, 'insurance cover is not wealth');
  const held = await call('manoj', 'GET', `/api/holdings/investor/${id}`);
  assert.equal(held.find((h) => h.id === fd.id).reference, 'FD123456');
  assert.equal(held.find((h) => h.id === fd.id).reference_last4, '3456');

  const pms = await call('manoj', 'GET', '/api/insights/lists/pms');
  assert.ok(!pms.rows.some((r) => r.id === id), 'a recorded PMS removes the client from PMS prospects');
  const due = await call('manoj', 'GET', '/api/holdings/due');
  assert.ok(due.some((d) => d.id === fd.id && d.event === 'Matures'));
  const x = await call('manoj', 'GET', `/api/investors/${id}`);
  assert.equal(x.products.find((p) => p.code === 'fixed_deposit').holds, true, 'holding marks the product as held');

  // Another RM can't see or touch it.
  assert.equal((await call('dhaval', 'GET', `/api/holdings/card/investor/${id}`, undefined, { raw: true })).status, 404);
  assert.equal((await call('dhaval', 'DELETE', `/api/holdings/${fd.id}`, undefined, { raw: true })).status, 404);
  await call('manoj', 'DELETE', `/api/holdings/${fd.id}`);
  assert.equal((await call('manoj', 'GET', `/api/holdings/card/investor/${id}`)).holdings.length, 2);

  const score = await call('manoj', 'GET', '/api/insights/score');
  assert.ok(score.score >= 0 && score.score <= 100 && score.parts.length === 5);
  assert.equal(score.parts.reduce((a, p) => a + p.points, 0), score.score);
  const firm = await call('admin', 'GET', '/api/insights/firm');
  assert.ok(firm.rms.some((r) => r.health && r.health.score === score.score));
});
