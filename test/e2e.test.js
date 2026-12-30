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


// Clients are people with money or a live SIP; zero-balance rows in the NJ report are counted separately.
async function activeClients(userId) {
  const { rows: [r] } = await db.query(
    `SELECT count(*)::int AS n FROM sangam.investors WHERE in_latest_feed AND owner_user_id = $1 AND (total_aum > 0 OR live_sip > 0)`, [userId]);
  return r.n;
}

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
  assert.ok(c.rmLinking.linked >= 15 && c.rmLinking.house === 1, `rm linking: ${JSON.stringify(c.rmLinking)}`);
  const { rows: [own] } = await db.query(
    `SELECT count(*) FILTER (WHERE owner_user_id IS NULL)::int AS house,
            count(DISTINCT owner_user_id)::int AS rms FROM sangam.investors`);
  assert.equal(own.house, 464, 'only the firm account stays unassigned; MyAdvisor Godhra is a team member');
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
  // The client list counts clients (money or a live SIP) like every other screen; zero-balance NJ rows on request.
  const mine = await call('manoj', 'GET', '/api/investors?pageSize=5');
  assert.equal(mine.total, await activeClients(users.manoj.id));
  const everyone = await call('manoj', 'GET', '/api/investors?pageSize=1&segment=everyone');
  assert.equal(everyone.total, 510);
  const zero = await call('manoj', 'GET', '/api/investors?pageSize=1&segment=dormant');
  assert.equal(mine.total + zero.total, 510, 'clients + zero-balance accounts = the whole NJ list');
  const theirs = await call('dhaval', 'GET', '/api/investors?pageSize=1');
  const peek = await call('manoj', 'GET', `/api/investors/${theirs.rows[0].id}`, undefined, { raw: true });
  assert.equal(peek.status, 404);
  const bm = await call('bmgr', 'GET', '/api/investors?pageSize=1');
  assert.equal(bm.total, await activeClients(users.manoj.id) + await activeClients(users.dhaval.id), 'branch manager sees the branch');
  const ops = await call('ops1', 'GET', '/api/investors?pageSize=1&segment=everyone');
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
  assert.equal(lb.rows.find((r) => r.id === users.manoj.id).investors, await activeClients(users.manoj.id));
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
  assert.equal(book.totals.clients, await activeClients(users.manoj.id));
  assert.equal(book.batch.salesFy.label, 'FY 2025-26');
  assert.equal(book.monthly.months.length, 13);
  assert.equal(book.bands.aum.length, 7);
  const other = await call('manoj', 'GET', `/api/insights/book?userId=${users.dhaval.id}`, undefined, { raw: true });
  assert.equal(other.status, 403, 'RMs only see their own book');
  const lb = await call('manoj', 'GET', '/api/insights/leaderboard');
  assert.ok(lb.rows.length >= 2);
  assert.equal(lb.rows.find((r) => r.id === users.manoj.id).clients, await activeClients(users.manoj.id));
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

// ── Investor List (master client report), SIP report, ticket upgrades, Excel export ──
const LIST_FILE = process.env.TEST_LIST_FILE;
const SIP_FILE = process.env.TEST_SIP_FILE;
const skipReports = skip || (!LIST_FILE || !SIP_FILE ? 'set TEST_LIST_FILE and TEST_SIP_FILE' : false);
const plainName = (p) => require('path').basename(p).replace(/^[0-9a-f]{8}-/, '');

test('investor list: becomes master, matches by UCC, totals tie out, BI cross-checks', { skip: skipReports }, async () => {
  const up = await upload('admin', fs.readFileSync(LIST_FILE), plainName(LIST_FILE));
  assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
  const s = up.body.summary;
  assert.equal(s.report, 'investor_list');
  assert.equal(up.body.errors.length, 0);
  const r = await call('admin', 'POST', `/api/imports/${up.body.id}/commit`);
  assert.equal(r.investors, s.rows);

  // Every row of the file is one current client, and Sangam's book adds up to the file's totals.
  const { rows: [t] } = await db.query(
    `SELECT count(*)::int AS n, sum(mf_aum) AS mf, sum(live_sip) AS sip FROM sangam.investors WHERE in_latest_feed`);
  assert.equal(t.n, s.rows, 'one Sangam client per row');
  assert.ok(Math.abs(Number(t.mf) - s.mfAum) < 1, 'MF AUM ties to the file');
  assert.ok(Math.abs(Number(t.sip) - s.liveSip) < 1, 'live SIP ties to the file');
  // NJ's Investor List shows 0 net sales for a client who took out more than they put in; Sangam keeps the real
  // (negative) figure, so net sales = gross sales − redemptions for every client.
  const { rows: [ns] } = await db.query(`SELECT count(*) FILTER (WHERE net_sales_fy < 0)::int AS outflow,
       count(*) FILTER (WHERE abs(net_sales_fy - (gross_sales_fy - redemptions_fy)) > 1)::int AS off
       FROM sangam.investors WHERE in_latest_feed AND gross_sales_fy IS NOT NULL`);
  assert.ok(ns.outflow > 0, 'clients with a net outflow show a negative net sale');
  assert.equal(ns.off, 0, 'net sales = gross sales − redemptions');
  const { rows: [snap] } = await db.query(`SELECT count(*)::int AS n, sum(mf_aum) AS mf FROM sangam.investor_snapshots WHERE batch_id = $1`, [up.body.id]);
  assert.equal(snap.n, s.rows); assert.ok(Math.abs(Number(snap.mf) - s.mfAum) < 1, 'snapshot ties to the file');

  // No UCC belongs to two clients; no client in the feed without an owner mapping row.
  const { rows: dupUcc } = await db.query(
    `SELECT u FROM sangam.investors, unnest(ucc) u GROUP BY u HAVING count(*) > 1`);
  assert.equal(dupUcc.length, 0, 'a UCC maps to exactly one client');
  // PAN and mobile are stored encrypted and decrypt to valid values.
  const { rows: [p] } = await db.query(`SELECT pan_enc, pan_last4, mobile_enc FROM sangam.investors WHERE pan_enc IS NOT NULL LIMIT 1`);
  assert.match(crypto.decrypt(p.pan_enc), /^[A-Z]{5}\d{4}[A-Z]$/);
  assert.equal(crypto.decrypt(p.pan_enc).slice(-4), p.pan_last4);
  assert.ok(!/[A-Z]{5}\d{4}/.test(p.pan_enc), 'PAN is not stored in clear');
  // The first Investor List after Business Insight is a baseline: no welcome flood.
  assert.equal(r.events?.new_investor || 0, 0);

  // A Business Insight report is now only a cross-check: compared with the book, never loaded.
  const parsedBi = require('../src/modules/imports/parser').parse(fs.readFileSync(NJ_FILE));
  const before = await db.query('SELECT sum(mf_aum) AS mf FROM sangam.investors WHERE in_latest_feed');
  const chk = await require('../src/modules/imports/crossCheck').crossCheck(parsedBi.rows, parsedBi.asOn);
  assert.equal(chk.report, 'business_insight_check');
  assert.equal(chk.matched + chk.missing, parsedBi.rows.length, 'every BI row is either matched or reported missing');
  assert.ok(chk.perRm.length > 0 && chk.perRm.every((r) => r.rm));
  const after = await db.query('SELECT sum(mf_aum) AS mf FROM sangam.investors WHERE in_latest_feed');
  assert.equal(after.rows[0].mf, before.rows[0].mf, 'a cross-check never changes the book');
  // Uploading the exact BI file that is already loaded is still refused.
  const bi = await upload('admin', fs.readFileSync(NJ_FILE), 'bi.xls');
  assert.equal(bi.status, 409);
});

test('investor list: reloading never overwrites what an RM typed', { skip: skipReports }, async () => {
  const { rows: [i] } = await db.query(`SELECT id FROM sangam.investors WHERE dob IS NOT NULL AND mobile_enc IS NOT NULL AND in_latest_feed LIMIT 1`);
  await call('admin', 'PATCH', `/api/investors/${i.id}`, { dob: '1980-05-05', mobile: '9999988888' });
  const latest = (await call('admin', 'GET', '/api/imports')).find((b) => b.status === 'committed');
  await call('admin', 'POST', `/api/imports/${latest.id}/revert`);
  const up = await upload('admin', fs.readFileSync(LIST_FILE), plainName(LIST_FILE));
  assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
  await call('admin', 'POST', `/api/imports/${up.body.id}/commit`);
  const { rows: [after] } = await db.query(`SELECT dob, mobile_enc FROM sangam.investors WHERE id = $1`, [i.id]);
  assert.equal(String(after.dob).slice(0, 10), '1980-05-05');
  assert.equal(crypto.decrypt(after.mobile_enc), '9999988888');
  const { rows: [t] } = await db.query(`SELECT count(*)::int AS n, sum(mf_aum) AS mf FROM sangam.investors WHERE in_latest_feed`);
  assert.equal(t.n, up.body.summary.rows, 'reload keeps exactly one client per row');
  assert.ok(Math.abs(Number(t.mf) - up.body.summary.mfAum) < 1);
});

test('sip report: dedupe, bounce actions, per-RM scope, revert', { skip: skipReports }, async () => {
  const buf = fs.readFileSync(SIP_FILE);
  const up = await upload('admin', buf, plainName(SIP_FILE));
  assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
  assert.equal(up.body.kind, 'sip_report');
  const s = up.body.summary;
  assert.ok(s.sipInstalments > 0 && s.bounced > 0);
  const r = await call('admin', 'POST', `/api/sips/batches/${up.body.id}/commit`);
  assert.equal(r.inserted, s.rows - s.alreadyLoaded);
  const { rows: [k] } = await db.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE status = 'cancelled' AND is_sip)::int AS b,
     count(*) FILTER (WHERE status = 'recovered')::int AS paid FROM sangam.sip_txns`);
  assert.equal(k.n, r.inserted);
  // Bounces the client paid within days (NJ's retry, or a one-time purchase in the same fund) are not bounces.
  assert.ok(s.paidLater > 0, 'the real report has bounces that were paid later');
  assert.equal(k.paid, s.paidLater, 'the preview and the saved data agree on what was paid later');
  assert.equal(k.b + k.paid, s.bounced);
  const { rows: [pair] } = await db.query(`SELECT b.amount AS bounced, p.amount AS paid, p.trxn_type, p.txn_date - b.txn_date AS gap,
       lower(b.scheme) = lower(p.scheme) AS same_fund FROM sangam.sip_txns b JOIN sangam.sip_txns p ON p.id = b.recovered_by LIMIT 1`);
  assert.ok(pair.same_fund && Number(pair.paid) >= Number(pair.bounced) && pair.gap >= 0 && pair.gap <= 15);
  const { rows: [noAct] } = await db.query(`SELECT count(*)::int AS n FROM sangam.opportunities o WHERE o.type = 'SIP_BOUNCE' AND o.status = 'open'
       AND NOT EXISTS (SELECT 1 FROM sangam.sip_txns t WHERE t.investor_id = o.investor_id AND t.status = 'cancelled' AND t.is_sip)`);
  assert.equal(noAct.n, 0, 'no follow-up for a client whose bounces were all paid');

  // Loading the same report again changes nothing.
  const again = await upload('admin', buf, plainName(SIP_FILE));
  assert.equal(again.status, 409);

  // One open SIP_BOUNCE action per bounced, matched client — owned by that client's RM.
  const { rows: [o] } = await db.query(
    `SELECT count(*)::int AS n, count(DISTINCT investor_id)::int AS c,
            count(*) FILTER (WHERE o.owner_user_id IS DISTINCT FROM i.owner_user_id)::int AS wrong
       FROM sangam.opportunities o JOIN sangam.investors i ON i.id = o.investor_id
      WHERE o.type = 'SIP_BOUNCE' AND o.status = 'open'`);
  assert.ok(o.n > 0); assert.equal(o.n, o.c, 'one action per client'); assert.equal(o.wrong, 0, 'action belongs to the client\'s RM');

  // An RM only sees their own bounces; the firm total is the sum of RMs plus house accounts.
  const mine = await call('manoj', 'GET', '/api/sips/bounces');
  const { rows: own } = await db.query(`SELECT id FROM sangam.investors WHERE owner_user_id = $1`, [users.manoj.id]);
  const ownIds = new Set(own.map((x) => x.id));
  assert.ok(mine.rows.every((x) => ownIds.has(x.id)), 'RM sees only own clients');
  const firm = await call('admin', 'GET', '/api/sips/overview');
  const matched = (await db.query(`SELECT count(*)::int AS n FROM sangam.sip_txns WHERE investor_id IS NOT NULL AND is_sip AND status = 'cancelled'`)).rows[0].n;
  assert.equal(firm.debits.bounced, matched);

  const lb = await call('manoj', 'GET', '/api/insights/leaderboard');
  assert.ok(lb.rows.some((x) => x.bounce_rate !== null && x.net_sip_fy !== null), 'leaderboard carries SIP measures');
  const score = await call('manoj', 'GET', '/api/insights/score');
  assert.equal(score.parts.length, 6, 'SIP discipline joins the health score');
  assert.ok(score.score >= 0 && score.score <= 100);

  // Undo removes its transactions and closes untouched bounce actions.
  await call('admin', 'POST', `/api/sips/batches/${up.body.id}/revert`);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM sangam.sip_txns')).rows[0].n, 0);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM sangam.opportunities WHERE type = 'SIP_BOUNCE' AND status = 'open'`)).rows[0].n, 0);
});

test('sip bounces: a retry or make-up payment is not a bounce; the next instalment closes the follow-up', { skip: skipReports }, async () => {
  const XLSX = require('xlsx');
  const [inv] = (await db.query(`SELECT id, name, ucc[1] AS ucc, owner_user_id FROM sangam.investors
     WHERE in_latest_feed AND array_length(ucc, 1) > 0 AND owner_user_id IS NOT NULL ORDER BY name LIMIT 1`)).rows;
  const head = ['NJ Trxn ID', 'Transaction Date', 'Trxn Type', 'Investor', 'Client Code ( UCC )', 'Scheme', 'Investment Amt', 'Trxn Status', 'Actual Status', 'Reason'];
  const row = (id, d, type, scheme, amt, ok) => [id, d, type, inv.name, inv.ucc, scheme, amt, ok ? 'PROCESSED' : 'CANCELED', ok ? 'Processed' : 'Cancelled', ok ? '-' : 'BALANCE INSUFFICIENT'];
  const book = (rows, name) => {
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), 'S');
    return [XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), name];
  };
  const load = async ([buf, name]) => {
    const up = await upload('admin', buf, name);
    assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
    await call('admin', 'POST', `/api/sips/batches/${up.body.id}/commit`);
    return up.body;
  };
  const st = async (id) => (await db.query('SELECT status FROM sangam.sip_txns WHERE nj_trxn_id = $1', [id])).rows[0]?.status;
  const action = async () => (await db.query(`SELECT status, closed_reason FROM sangam.opportunities WHERE type = 'SIP_BOUNCE' AND investor_id = $1
     ORDER BY created_at DESC LIMIT 1`, [inv.id])).rows[0];

  // November: fund A bounced and NJ's retry went through 3 days later; fund B bounced and the client paid it as a
  // one-time purchase; fund C bounced and stayed unpaid. Fund D: two SIPs on the same day, a ₹3,000 one bounced and a
  // ₹5,000 one went through: that is still a bounce.
  const nov = await load(book([
    row('91001', '06/11/2026', 'Purchase(SIP)', 'Fund A - Gr', 2000, false), row('91002', '09/11/2026', 'Purchase(SIP)', 'Fund A - Gr', 2000, true),
    row('91003', '10/11/2026', 'Purchase(SIP)', 'Fund B - Gr', 1500, false), row('91004', '14/11/2026', 'Purchase(PIP)', 'Fund B - Gr', 1500, true),
    row('91005', '12/11/2026', 'Purchase(SIP)', 'Fund C - Gr', 3000, false),
    row('91006', '13/11/2026', 'Purchase(SIP)', 'Fund D - Gr', 3000, false), row('91007', '13/11/2026', 'Purchase(SIP)', 'Fund D - Gr', 5000, true),
  ], 'sipbounce_nov.xlsx'));
  assert.equal(nov.summary.paidLater, 2);
  assert.ok(nov.warnings.some((w) => /2 bounces were paid within 15 days/.test(w)));
  assert.equal(await st('91001'), 'recovered'); assert.equal(await st('91003'), 'recovered');
  assert.equal(await st('91005'), 'cancelled'); assert.equal(await st('91006'), 'cancelled');
  let a = await action();
  assert.equal(a.status, 'open');
  const list = (await call('admin', 'GET', '/api/sips/bounces', undefined)).rows.find((x) => x.id === inv.id);
  assert.deepEqual(list.funds.map((f) => f.scheme).sort(), ['Fund C - Gr', 'Fund D - Gr'], 'only unpaid bounces are listed');

  // December's report: fund C's and fund D's next instalments go through: nothing left to chase.
  const dec = await load(book([row('92001', '12/12/2026', 'Purchase(SIP)', 'Fund C - Gr', 3000, true), row('92002', '13/12/2026', 'Purchase(SIP)', 'Fund D - Gr', 3000, true),
    row('91006', '13/11/2026', 'Purchase(SIP)', 'Fund D - Gr', 3000, true)], 'sipbounce_dec.xlsx'));
  a = await action();
  assert.equal(a.status, 'converted'); assert.equal(a.closed_reason, 'The next instalment went through');
  assert.equal(await st('91006'), 'processed', 'NJ later showed the same debit as processed: it went through');

  // A follow-up whose bounce NJ later corrected to processed (no bounce left at all) closes too, on the hourly check,
  // so Today and Actions never show a client the Bounces page no longer lists.
  const reopen = () => db.query(`UPDATE sangam.opportunities SET status = 'open', closed_at = NULL, closed_reason = NULL
     WHERE type = 'SIP_BOUNCE' AND investor_id = $1`, [inv.id]);
  await reopen();
  await db.query(`DELETE FROM sangam.sip_txns WHERE nj_trxn_id IN ('92001','92002')`);
  await db.query(`UPDATE sangam.sip_txns SET status = 'processed' WHERE nj_trxn_id = '91005'`);
  await require('../src/jobs/tasks').sipRecoveries();
  assert.equal((await action()).status, 'converted');
  // While a bounce in the latest report's dates is still unpaid, it stays open; an older one the latest report
  // doesn't list (as on the Bounces page) does not keep it open.
  await reopen();
  await db.query(`UPDATE sangam.sip_txns SET status = 'cancelled', txn_date = '2026-12-12' WHERE nj_trxn_id = '91005'`);
  await require('../src/jobs/tasks').sipRecoveries();
  assert.equal((await action()).status, 'open');
  assert.ok((await call('admin', 'GET', '/api/sips/bounces')).rows.some((x) => x.id === inv.id), 'and the Bounces page lists it');
  await db.query(`UPDATE sangam.sip_txns SET txn_date = '2026-11-12' WHERE nj_trxn_id = '91005'`);
  await require('../src/jobs/tasks').sipRecoveries();
  assert.equal((await action()).status, 'converted');
  assert.ok(!(await call('admin', 'GET', '/api/sips/bounces')).rows.some((x) => x.id === inv.id));

  // Undoing December reopens nothing by itself but the bounces stay bounces; undoing November clears it all.
  await db.query(`UPDATE sangam.opportunities SET status = 'converted' WHERE type = 'SIP_BOUNCE' AND investor_id = $1`, [inv.id]);
  await call('admin', 'POST', `/api/sips/batches/${dec.id}/revert`);
  assert.equal(await st('91005'), 'cancelled');
  await db.query(`UPDATE sangam.sip_txns SET status = 'cancelled' WHERE nj_trxn_id = '91006'`);
  await call('admin', 'POST', `/api/sips/batches/${nov.id}/revert`);
  assert.equal(await st('91001'), undefined);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM sangam.opportunities WHERE type = 'SIP_BOUNCE' AND status = 'open'`)).rows[0].n, 0);
});

test('tickets: raiser edits, closes early, withdraws; tags, files, rating', { skip }, async () => {
  const cats = await call('manoj', 'GET', '/api/tickets/categories');
  const sip = cats.find((c) => c.code === 'sip_issue');
  assert.ok(sip, 'SIP ticket type exists');
  const t = await call('manoj', 'POST', '/api/tickets', { categoryId: sip.id, subject: 'Mandate failing' });
  const ed = await call('manoj', 'PATCH', `/api/tickets/${t.id}`, { subject: 'Mandate failing at HDFC', priority: 'critical' });
  assert.equal(ed.subject, 'Mandate failing at HDFC'); assert.ok(ed.edited_at);
  assert.equal((await call('dhaval', 'PATCH', `/api/tickets/${t.id}`, { subject: 'hijack' }, { raw: true })).status, 404, 'others cannot edit');

  // Tagging someone lets them see and follow the ticket.
  await call('manoj', 'POST', `/api/tickets/${t.id}/comments`, { body: 'Please look', mentionIds: [users.dhaval.id] });
  const seen = await call('dhaval', 'GET', `/api/tickets/${t.id}`);
  assert.ok(seen.watchers.some((w) => w.id === users.dhaval.id));
  const { rows: [n] } = await db.query(`SELECT count(*)::int AS n FROM sangam.notifications WHERE user_id = $1 AND title LIKE '%tagged you%'`, [users.dhaval.id]);
  assert.equal(n.n, 1);

  // Files: allowed types only, downloadable, removable by the uploader.
  const fd = new FormData(); fd.append('file', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'form.pdf');
  const f = await call('manoj', 'POST', `/api/tickets/${t.id}/files`, fd);
  const bad = new FormData(); bad.append('file', new Blob(['<script>'], { type: 'text/html' }), 'x.html');
  assert.equal((await call('manoj', 'POST', `/api/tickets/${t.id}/files`, bad, { raw: true })).status, 400);
  const dl = await fetch(`${base}/api/tickets/${t.id}/files/${f.id}`, { headers: { Authorization: `Bearer ${tokens.dhaval}` } });
  assert.equal(dl.status, 200); assert.equal(await dl.text(), '%PDF-1.4 test');
  assert.equal((await call('dhaval', 'DELETE', `/api/tickets/${t.id}/files/${f.id}`, undefined, { raw: true })).status, 403);

  // The raiser can close it as sorted at any time.
  const closed = await call('manoj', 'POST', `/api/tickets/${t.id}/transition`, { status: 'closed', note: 'Client fixed it with the bank' });
  assert.equal(closed.status, 'closed'); assert.ok(closed.resolved_at);
  const w = await call('manoj', 'POST', '/api/tickets', { categoryId: sip.id, subject: 'Raised by mistake' });
  assert.equal((await call('manoj', 'POST', `/api/tickets/${w.id}/transition`, { status: 'cancelled' })).status, 'cancelled', 'withdraw needs no note');

  // Normal path ends with a rating.
  const r = await call('manoj', 'POST', '/api/tickets', { categoryId: sip.id, subject: 'Restart SIP' });
  await call('ops1', 'POST', `/api/tickets/${r.id}/transition`, { status: 'resolved', note: 'New mandate registered' });
  const done = await call('manoj', 'POST', `/api/tickets/${r.id}/transition`, { status: 'closed', rating: 5, note: 'Fast' });
  assert.equal(done.rating, 5); assert.equal(done.rating_note, 'Fast'); assert.equal(done.resolution_note, 'New mandate registered');
});

test('exports: Excel is built server-side, formulas defused, every export audited', { skip }, async () => {
  const before = (await db.query(`SELECT count(*)::int AS n FROM sangam.audit_log WHERE action = 'export'`)).rows[0].n;
  const res = await fetch(`${base}/api/exports`, { method: 'POST', headers: { Authorization: `Bearer ${tokens.manoj}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bounces', columns: ['Client', 'Mobile'], rows: [['=HYPERLINK("x")', '9800000000']] }) });
  assert.equal(res.status, 200);
  const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  assert.equal(ws.A2.v, '\'=HYPERLINK("x")'); assert.ok(!ws.A2.f, 'no formula');
  const cl = await fetch(`${base}/api/investors/export.xlsx`, { headers: { Authorization: `Bearer ${tokens.manoj}` } });
  const rows = XLSX.utils.sheet_to_json(XLSX.read(Buffer.from(await cl.arrayBuffer()), { type: 'buffer' }).Sheets.Clients);
  assert.equal(rows.length, await activeClients(users.manoj.id), 'an RM exports exactly their own clients');
  const { rows: a } = await db.query(`SELECT after FROM sangam.audit_log WHERE action = 'export' AND actor_id = $1 ORDER BY id DESC LIMIT 2`, [users.manoj.id]);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM sangam.audit_log WHERE action = 'export'`)).rows[0].n - before, 2);
  assert.ok(a.some((x) => x.after.sensitive.includes('Mobile')));
});

test('cockpit: move clients sticks across uploads, hand back, bulk targets, grid scope', { skip: skipReports }, async () => {
  const { rows: picked } = await db.query(
    `SELECT id FROM sangam.investors WHERE owner_user_id = $1 AND in_latest_feed AND total_aum > 0 ORDER BY total_aum DESC LIMIT 3`, [users.manoj.id]);
  assert.equal(picked.length, 3, 'manoj needs clients for this test');
  const ids = picked.map((r) => r.id);
  assert.equal((await call('manoj', 'POST', '/api/cockpit/reassign', { investorIds: ids, toUserId: users.dhaval.id }, { raw: true })).status, 403);
  const r = await call('admin', 'POST', '/api/cockpit/reassign', { investorIds: ids, toUserId: users.dhaval.id, reason: 'test' });
  assert.equal(r.moved, 3);
  const owners = async () => (await db.query('SELECT owner_user_id FROM sangam.investors WHERE id = ANY($1)', [ids])).rows.map((x) => x.owner_user_id);
  assert.ok((await owners()).every((o) => o === users.dhaval.id));
  const { rows: [n] } = await db.query(`SELECT count(*)::int AS n FROM sangam.notifications WHERE user_id = $1 AND created_at > now() - interval '1 minute'`, [users.dhaval.id]);
  assert.ok(n.n >= 1, 'new RM is told');

  // A fresh NJ upload still says manoj — the admin's move must hold.
  const latest = (await call('admin', 'GET', '/api/imports')).find((b) => b.status === 'committed' && b.source === 'nj_investor_list');
  await call('admin', 'POST', `/api/imports/${latest.id}/revert`);
  const up = await upload('admin', fs.readFileSync(LIST_FILE), plainName(LIST_FILE));
  assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
  await call('admin', 'POST', `/api/imports/${up.body.id}/commit`);
  assert.ok((await owners()).every((o) => o === users.dhaval.id), 'move survives the upload');

  // Hand back to the NJ mapping.
  const back = await call('admin', 'POST', '/api/cockpit/reassign', { investorIds: ids, toUserId: null });
  assert.equal(back.moved, 3);
  assert.ok((await owners()).every((o) => o === users.manoj.id));
  const { rows: [ov] } = await db.query('SELECT count(*)::int AS n FROM sangam.investors WHERE id = ANY($1) AND owner_override IS NOT NULL', [ids]);
  assert.equal(ov.n, 0);

  // One target for two RMs.
  const month = new Date().toISOString().slice(0, 7);
  await call('admin', 'POST', '/api/cockpit/targets', { userIds: [users.manoj.id, users.dhaval.id], periodStart: `${month}-01`, metric: 'sips_started', targetValue: 10 });
  const { rows: tg } = await db.query(`SELECT user_id FROM sangam.targets WHERE metric = 'sips_started' AND period_start = $1 AND target_value = 10`, [`${month}-01`]);
  assert.equal(tg.length, 2);

  const grid = await call('admin', 'GET', '/api/cockpit/grid');
  assert.ok(grid.rows.find((x) => x.id === users.manoj.id).health_score !== undefined);
  assert.equal((await call('manoj', 'GET', '/api/cockpit/grid', undefined, { raw: true })).status, 403);
  const tr = await call('admin', 'GET', `/api/cockpit/trends?userId=${users.manoj.id}`);
  assert.ok(tr.points.length >= 1);
  const ex = await call('admin', 'GET', '/api/cockpit/exports');
  assert.ok(ex.some((e) => e.name === 'Bounces'));
});

test('review meetings: pack, save with actions as tasks, RM sees own, others cannot', { skip: skipReports }, async () => {
  const today = new Date().toISOString().slice(0, 10);
  const q = `from=${today.slice(0, 8)}01&to=${today}`;
  assert.equal((await call('manoj', 'GET', `/api/meetings/pack/${users.manoj.id}?${q}`, undefined, { raw: true })).status, 403);
  const p = await call('bmgr', 'GET', `/api/meetings/pack/${users.manoj.id}?${q}`);
  assert.equal(p.rm.id, users.manoj.id);
  assert.equal(p.book.totals.clients, await activeClients(users.manoj.id), 'pack agrees with the book');
  assert.ok(p.leaderboard.rows.length >= 2 && p.score && p.activity.values && p.sips.overview);
  assert.deepEqual(p.history, []);

  const m = await call('bmgr', 'POST', '/api/meetings', { rmId: users.manoj.id, heldOn: today, periodFrom: `${today.slice(0, 8)}01`, periodTo: today,
    rating: 4, strengths: 'SIP reach', concerns: 'Contact reach', notes: 'Talked', nextMeeting: today,
    actions: [{ title: 'Call top 10 quiet clients', dueOn: today, priority: 'high' }, { title: 'Follow up bounces', dueOn: today }] });
  const { rows: tasks } = await db.query('SELECT assigned_to, created_by FROM sangam.tasks WHERE meeting_id = $1', [m.id]);
  assert.equal(tasks.length, 2);
  assert.ok(tasks.every((t) => t.assigned_to === users.manoj.id && t.created_by === users.bmgr.id));

  const mine = await call('manoj', 'GET', '/api/meetings');
  assert.equal(mine.length, 1); assert.equal(mine[0].actions, 2);
  const got = await call('manoj', 'GET', `/api/meetings/${m.id}`);
  assert.equal(got.rating, 4); assert.equal(got.actions.length, 2); assert.ok(got.snapshot.aum !== undefined);
  assert.equal((await call('dhaval', 'GET', `/api/meetings/${m.id}`, undefined, { raw: true })).status, 403);
  assert.equal((await call('manoj', 'PATCH', `/api/meetings/${m.id}`, { notes: 'x' }, { raw: true })).status, 403);

  await call('bmgr', 'PATCH', `/api/meetings/${m.id}`, { rating: 5, notes: 'Updated', actions: [{ title: 'Third action', dueOn: today }] });
  const again = await call('bmgr', 'GET', `/api/meetings/${m.id}`);
  assert.equal(again.rating, 5); assert.equal(again.actions.length, 3);

  const p2 = await call('admin', 'GET', `/api/meetings/pack/${users.manoj.id}?${q}`);
  assert.equal(p2.history.length, 1); assert.equal(p2.history[0].actions.length, 3);
  await call('bmgr', 'DELETE', `/api/meetings/${m.id}`);
  assert.equal((await call('manoj', 'GET', '/api/meetings')).length, 0);
});

test('investor list: first list may share its date with the Business Insight report it replaces', { skip: skipReports }, async () => {
  const lists = (await call('admin', 'GET', '/api/imports')).filter((b) => b.status === 'committed' && b.source === 'nj_investor_list');
  for (const b of lists.sort((x, y) => y.as_on_date.localeCompare(x.as_on_date))) await call('admin', 'POST', `/api/imports/${b.id}/revert`);
  const bi = (await call('admin', 'GET', '/api/imports')).find((b) => b.status === 'committed');
  assert.equal(bi.source, 'nj_business_insight');
  // Pretend NJ's Business Insight was downloaded the same day as the Investor List.
  const up0 = await upload('admin', fs.readFileSync(LIST_FILE), plainName(LIST_FILE));
  const listDate = up0.body.as_on_date.slice(0, 10);
  await call('admin', 'POST', `/api/imports/${up0.body.id}/discard`).catch(() => {});
  await db.query('UPDATE sangam.import_batches SET as_on_date = $2 WHERE id = $1', [bi.id, listDate]);

  const up = await upload('admin', fs.readFileSync(LIST_FILE), plainName(LIST_FILE));
  assert.equal(up.status, 201); assert.equal(up.body.status, 'validated', JSON.stringify(up.body.errors));
  await call('admin', 'POST', `/api/imports/${up.body.id}/commit`);
  const st = async (id) => (await db.query('SELECT status FROM sangam.import_batches WHERE id = $1', [id])).rows[0].status;
  assert.equal(await st(bi.id), 'superseded');
  assert.equal(await activeClients(users.manoj.id) > 0, true);

  // Undo the list: the Business Insight report is current again.
  await call('admin', 'POST', `/api/imports/${up.body.id}/revert`);
  assert.equal(await st(bi.id), 'committed');
  const { rows: [n] } = await db.query('SELECT count(*)::int AS n FROM sangam.investors WHERE in_latest_feed');
  assert.equal(n.n, bi.row_count);
  const again = await upload('admin', fs.readFileSync(LIST_FILE), plainName(LIST_FILE));
  assert.equal(again.body.status, 'validated');
  await call('admin', 'POST', `/api/imports/${again.body.id}/commit`);
  assert.equal(await st(bi.id), 'superseded');
});

test('senior RM: own book, plus the performance of the RMs who report to them', { skip }, async () => {
  const u = await call('admin', 'POST', '/api/org/users', { username: 'senior1', fullName: 'Senior One', role: 'senior_rm', tempPassword: 'Welcome12345' });
  users.senior1 = u;
  tokens.senior1 = (await call(null, 'POST', '/api/auth/login', { username: 'senior1', password: 'Welcome12345' })).token;
  tokens.senior1 = (await call('senior1', 'POST', '/api/auth/change-password', { currentPassword: 'Welcome12345', newPassword: 'senior1Pass12345' })).token;
  await call('admin', 'PATCH', `/api/org/users/${users.manoj.id}`, { managerId: u.id });
  const me = await call('senior1', 'GET', '/api/auth/me');
  assert.deepEqual(me.juniors, [users.manoj.id]);
  assert.ok(me.permissions.includes('team.juniors'));
  // A junior's growth and SIPs open; anyone else's do not; client lists stay their own.
  assert.equal((await call('senior1', 'GET', `/api/insights/book?userId=${users.manoj.id}`, undefined, { raw: true })).status, 200);
  assert.equal((await call('senior1', 'GET', `/api/performance?userId=${users.manoj.id}`, undefined, { raw: true })).status, 200);
  assert.equal((await call('senior1', 'GET', `/api/sips/overview?userId=${users.manoj.id}`, undefined, { raw: true })).status, 200);
  assert.equal((await call('senior1', 'GET', `/api/insights/book?userId=${users.dhaval.id}`, undefined, { raw: true })).status, 403);
  assert.equal((await call('senior1', 'GET', `/api/performance?userId=${users.dhaval.id}`, undefined, { raw: true })).status, 403);
  assert.equal((await call('senior1', 'GET', '/api/investors?pageSize=1')).total, 0, 'a senior with no clients of their own lists none');
  assert.equal((await call('senior1', 'GET', '/api/cockpit/grid', undefined, { raw: true })).status, 403);
  // A senior RM holds a book, so leaders set targets for them like any RM.
  const tg = await call('admin', 'GET', '/api/targets');
  assert.ok(tg.rows.some((r) => r.userId === u.id));
  await call('admin', 'PATCH', `/api/org/users/${users.manoj.id}`, { managerId: users.bmgr.id });
  assert.deepEqual((await call('senior1', 'GET', '/api/auth/me')).juniors, []);
});

test('team feed: posts, wins, events with RSVPs and alerts, client meetings, reactions, comments', { skip }, async () => {
  const inAnHour = new Date(Date.now() + 3600e3).toISOString();
  const unread = async (who) => (await call(who, 'GET', '/api/notifications')).items.filter((n) => !n.is_read);
  const before = (await unread('dhaval')).length;
  const ev = await call('admin', 'POST', '/api/feed', { kind: 'event', title: 'Monthly team meeting', startsAt: inAnHour, place: 'Board room' });
  assert.equal((await unread('dhaval')).length, before + 1, 'everyone is told about a firm event');
  await call('dhaval', 'POST', `/api/feed/${ev.id}/rsvp`, { answer: 'going' });
  await call('manoj', 'POST', `/api/feed/${ev.id}/rsvp`, { answer: 'maybe' });
  await call('manoj', 'POST', `/api/feed/${ev.id}/rsvp`, { answer: 'going' });

  const cm = await call('manoj', 'POST', '/api/feed', { kind: 'client_meeting', title: 'SIP review', startsAt: inAnHour, clientName: 'Shah family', place: 'Alkapuri' });
  const m0 = (await unread('manoj')).length;
  await call('dhaval', 'POST', `/api/feed/${cm.id}/rsvp`, { answer: 'going' });
  assert.equal((await unread('manoj')).length, m0 + 1, 'the RM hears that someone can join');

  const win = await call('dhaval', 'POST', '/api/feed', { kind: 'win', body: 'Closed a ₹50,000 SIP today' });
  assert.equal((await call('manoj', 'POST', `/api/feed/${win.id}/react`, { reaction: 'clap' })).on, true);
  assert.equal((await call('manoj', 'POST', `/api/feed/${win.id}/react`, { reaction: 'clap' })).on, false, 'a second tap takes it back');
  await call('manoj', 'POST', `/api/feed/${win.id}/react`, { reaction: 'celebrate' });
  await call('ops1', 'POST', `/api/feed/${win.id}/comments`, { body: 'Well done!' });

  const feed = await call('ops1', 'GET', '/api/feed');
  const byId = Object.fromEntries(feed.rows.map((p) => [p.id, p]));
  assert.equal(byId[ev.id].rsvps.filter((r) => r.answer === 'going').length, 2);
  assert.deepEqual(byId[win.id].reactions, { celebrate: 1 });
  assert.equal(byId[win.id].comment_count, 1);
  assert.equal(byId[cm.id].client_name, 'Shah family');
  const up = await call('manoj', 'GET', '/api/feed/upcoming');
  assert.deepEqual(up.map((e) => e.id).sort(), [ev.id, cm.id].sort());
  assert.equal(up.find((e) => e.id === ev.id).my_rsvp, 'going');

  assert.equal((await call('manoj', 'DELETE', `/api/feed/${win.id}`, undefined, { raw: true })).status, 403, 'only the author or leadership removes');
  assert.equal((await call('manoj', 'POST', `/api/feed/${win.id}/pin`, { pinned: true }, { raw: true })).status, 403);
  await call('admin', 'POST', `/api/feed/${win.id}/pin`, { pinned: true });
  assert.equal((await call('manoj', 'GET', '/api/feed')).rows[0].id, win.id, 'pinned posts sit on top');
  await call('dhaval', 'DELETE', `/api/feed/${win.id}`);
  assert.ok(!(await call('manoj', 'GET', '/api/feed')).rows.some((p) => p.id === win.id));
  assert.equal((await call('manoj', 'POST', '/api/feed', { kind: 'event', title: 'No time' }, { raw: true })).status, 400, 'events need a time');
});

test('milestones: posted once after an upload, removed on undo, birthdays and anniversaries each morning', { skip }, async () => {
  const milestones = require('../src/modules/milestones/service');
  const q = (sql, p) => db.query(sql, p).then((r) => r.rows);
  const [L] = await q(`SELECT * FROM sangam.import_batches WHERE status = 'committed' ORDER BY as_on_date DESC, committed_at DESC LIMIT 1`);
  // The RM with the biggest book in the latest report is the one whose milestone we stage.
  const [top] = await q(`SELECT s.owner_user_id AS id, sum(s.total_aum)::float AS aum FROM sangam.investor_snapshots s
     JOIN sangam.users u ON u.id = s.owner_user_id AND u.is_active WHERE s.batch_id = $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 1`, [L.id]);
  const [firm] = await q('SELECT sum(total_aum)::float AS aum FROM sangam.investor_snapshots WHERE batch_id = $1', [L.id]);

  // Settings: leadership only; marks set just above today's figures.
  assert.equal((await call('manoj', 'GET', '/api/milestones/rules', undefined, { raw: true })).status, 403);
  await call('admin', 'PATCH', '/api/milestones/rules/rm_aum', { steps: [Math.floor(top.aum) + 1_00_000, Math.floor(top.aum) + 5_00_000] });
  await call('admin', 'PATCH', '/api/milestones/rules/firm_aum', { steps: [Math.floor(firm.aum) + 1_00_000] });
  assert.equal((await call('admin', 'PATCH', '/api/milestones/rules/rm_aum', { steps: ['x'] }, { raw: true })).status, 400);

  // A "next" report: same as the latest, with ₹10 L more for that RM and one ₹40k new SIP.
  const [nb] = await q(
    `INSERT INTO sangam.import_batches (file_name, file_hash, as_on_date, fy, status, row_count, summary, warnings, errors, uploaded_by, source, committed_at)
     SELECT 'next.xlsx', md5(random()::text), as_on_date + 7, fy, 'committed', row_count, '{}', '[]', '[]', uploaded_by, source, now()
       FROM sangam.import_batches WHERE id = $1 RETURNING id`, [L.id]);
  const cols = (await q(`SELECT string_agg(column_name, ', ') AS c FROM information_schema.columns
     WHERE table_schema = 'sangam' AND table_name = 'investor_snapshots' AND column_name NOT IN ('batch_id','as_on_date','id')`))[0].c;
  await db.query(`INSERT INTO sangam.investor_snapshots (batch_id, as_on_date, ${cols}) SELECT $1, as_on_date + 7, ${cols}
     FROM sangam.investor_snapshots WHERE batch_id = $2`, [nb.id, L.id]);
  const [inv] = await q(`SELECT investor_id FROM sangam.investor_snapshots WHERE batch_id = $1 AND owner_user_id = $2 ORDER BY total_aum DESC LIMIT 1`, [nb.id, top.id]);
  await db.query('UPDATE sangam.investor_snapshots SET total_aum = total_aum + 1000000 WHERE batch_id = $1 AND investor_id = $2', [nb.id, inv.investor_id]);
  await db.query(`INSERT INTO sangam.investor_events (investor_id, batch_id, event_type, old_value, new_value, amount) VALUES ($1,$2,'sip_started','0','40000',40000)`,
    [inv.investor_id, nb.id]);

  const r1 = await milestones.afterNjCommit(nb.id);
  const posts = async () => q(`SELECT milestone, title, subject_id FROM sangam.feed_posts WHERE source_ref = $1 AND deleted_at IS NULL ORDER BY milestone`, [`nj:${nb.id}`]);
  const got = await posts();
  assert.deepEqual(got.map((p) => p.milestone), ['big_sip', 'firm_aum', 'rm_aum'], JSON.stringify(r1));
  assert.match(got.find((p) => p.milestone === 'rm_aum').title, /crossed ₹[\d.]+ (Cr|L) AUM/);
  assert.match(got.find((p) => p.milestone === 'big_sip').title, /brought in a ₹40k monthly SIP/);
  assert.equal((await q(`SELECT count(*)::int AS n FROM sangam.milestones_hit WHERE rule = 'rm_aum' AND source_ref = $1`, [`nj:${nb.id}`]))[0].n, 2, 'both marks recorded, one post');
  assert.equal((await milestones.afterNjCommit(nb.id)).posts, 0, 'never posted twice');

  // Admin can open what is behind a milestone: the client and amount; nobody else can.
  const [sipPost] = await q(`SELECT id FROM sangam.feed_posts WHERE source_ref = $1 AND milestone = 'big_sip'`, [`nj:${nb.id}`]);
  const det = await call('admin', 'GET', `/api/feed/${sipPost.id}/details`);
  assert.equal(det.rows.length, 1); assert.equal(det.rows[0].investor_id, inv.investor_id); assert.equal(det.rows[0].amount, 40000);
  assert.equal(det.rows[0].what, 'New SIP');
  assert.equal((await call('manoj', 'GET', `/api/feed/${sipPost.id}/details`, undefined, { raw: true })).status, 403);
  const [aumPost] = await q(`SELECT id FROM sangam.feed_posts WHERE source_ref = $1 AND milestone = 'rm_aum'`, [`nj:${nb.id}`]);
  const ad = await call('admin', 'GET', `/api/feed/${aumPost.id}/details`);
  assert.equal(Math.round(ad.summary.find(([k]) => k === 'Change')[1]), 1000000);
  assert.equal(ad.rows[0].investor_id, inv.investor_id, 'the client who moved it is listed first');
  const [firmPost] = await q(`SELECT id FROM sangam.feed_posts WHERE source_ref = $1 AND milestone = 'firm_aum'`, [`nj:${nb.id}`]);
  assert.equal((await call('admin', 'GET', `/api/feed/${firmPost.id}/details`)).rows[0].change, 1000000);

  // The feed shows Sangam as the author and the person it celebrates; only leadership can remove it.
  const mp = (await call('manoj', 'GET', '/api/feed?kind=win')).rows.find((p) => p.milestone === 'rm_aum');
  assert.ok(mp && mp.author_id === null && mp.subject_id === top.id && mp.author === null);
  assert.equal((await call('manoj', 'DELETE', `/api/feed/${mp.id}`, undefined, { raw: true })).status, 403);

  // Undoing the upload removes its posts; a corrected upload can earn them again.
  await db.tx((c) => milestones.undo(c, `nj:${nb.id}`));
  assert.equal((await posts()).length, 0);
  assert.equal((await milestones.afterNjCommit(nb.id)).posts, 3);

  // Morning: birthday and work anniversary from Settings → People, once a day.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  await call('admin', 'PATCH', `/api/org/users/${users.dhaval.id}`, { birthDate: `1994${today.slice(4)}`, joinedOn: `${Number(today.slice(0, 4)) - 3}${today.slice(4)}` });
  assert.equal((await call('admin', 'GET', '/api/org/users')).find((u) => u.id === users.dhaval.id).birth_date, `1994${today.slice(4)}`);
  const d0 = (await call('dhaval', 'GET', '/api/notifications')).items.length;
  const r2 = await milestones.daily(today);
  assert.equal(r2.birthdays, 1); assert.equal(r2.anniversaries, 1);
  assert.equal((await milestones.daily(today)).birthdays, 0, 'one birthday post a year');
  const bday = (await call('manoj', 'GET', '/api/feed')).rows.find((p) => p.milestone === 'birthday');
  assert.equal(bday.title, 'Happy birthday, dhaval! 🎂');
  assert.ok((await call('manoj', 'GET', '/api/feed')).rows.some((p) => p.milestone === 'work_anniversary' && /completes 3 years/.test(p.title)));
  assert.ok((await call('dhaval', 'GET', '/api/notifications')).items.length > d0, 'the person is told');
  const n1 = (await call('dhaval', 'GET', '/api/notifications')).items.length;
  await call('manoj', 'POST', `/api/feed/${bday.id}/comments`, { body: 'Happy birthday!' });
  assert.equal((await call('dhaval', 'GET', '/api/notifications')).items.length, n1 + 1, 'wishes reach the birthday person');

  // Switched off → nothing posted.
  await call('admin', 'PATCH', '/api/milestones/rules/birthday', { enabled: false });
  await db.query("DELETE FROM sangam.milestones_hit WHERE rule = 'birthday'");
  assert.equal((await milestones.daily(today)).birthdays, 0);
  const rules = await call('admin', 'GET', '/api/milestones/rules');
  assert.equal(rules.find((r) => r.code === 'birthday').enabled, false);

  // Leave the database as it was.
  await db.tx((c) => milestones.undo(c, `nj:${nb.id}`));
  await db.query('DELETE FROM sangam.investor_events WHERE batch_id = $1', [nb.id]);
  await db.query('DELETE FROM sangam.investor_snapshots WHERE batch_id = $1', [nb.id]);
  await db.query(`UPDATE sangam.import_batches SET status = 'reverted' WHERE id = $1`, [nb.id]);
});

test('ops to-do: note a task given verbally, move it along, the giver is told, the ops manager sees the team', { skip }, async () => {
  const unread = async (who) => (await call(who, 'GET', '/api/notifications')).items.filter((n) => !n.is_read);
  const tomorrow = new Date(Date.now() + 86400e3).toISOString();
  const before = (await unread('dhaval')).length;
  const t = await call('ops1', 'POST', '/api/tasks', { title: 'Update nominee for Shah folio', dueAt: tomorrow, givenBy: users.dhaval.id });
  const other = await call('ops1', 'POST', '/api/tasks', { title: 'Courier cheque to CAMS', dueAt: tomorrow, givenByName: 'Mr Mehta (client)', givenOn: '2026-12-15' });
  assert.equal((await unread('dhaval')).length, before + 1, 'the giver hears it was noted');
  assert.match((await unread('dhaval'))[0].title, /ops1 noted down your task/);

  const mine = await call('ops1', 'GET', '/api/tasks?view=mine');
  const row = mine.find((x) => x.id === t.id);
  assert.equal(row.given_by_label, 'dhaval');
  assert.equal(mine.find((x) => x.id === other.id).given_by_label, 'Mr Mehta (client)');
  assert.equal(mine.find((x) => x.id === other.id).given_on, '2026-12-15');

  // Progress starts the task; waiting and notes are logged.
  const p = await call('ops1', 'PATCH', `/api/tasks/${t.id}`, { progress: 40 });
  assert.equal(p.status, 'in_progress');
  await call('ops1', 'PATCH', `/api/tasks/${t.id}`, { waitingOn: 'client signature' });
  await call('ops1', 'PATCH', `/api/tasks/${t.id}`, { note: 'Form sent to the client' });
  const d = await call('ops1', 'GET', `/api/tasks/${t.id}`);
  assert.equal(d.updates.length, 3);
  assert.equal(d.waiting_on, 'client signature');
  assert.equal(d.notes, 1);
  assert.equal((await call('ops1', 'GET', '/api/tasks?view=mine')).find((x) => x.id === t.id).notes, 1);

  // Only the ops manager and leadership see the whole ops team.
  assert.equal((await call('ops1', 'GET', '/api/tasks?view=ops', undefined, { raw: true })).status, 403);
  assert.equal((await call('manoj', 'GET', '/api/tasks?view=ops', undefined, { raw: true })).status, 403);
  const team = await call('opsmgr', 'GET', '/api/tasks?view=ops');
  assert.ok(team.some((x) => x.id === t.id && x.assignee === 'ops1'));
  assert.ok(team.every((x) => ['ops_manager', 'ops_executive'].includes(x.assignee_role)));
  // The giver sees it in what they handed out.
  assert.ok((await call('dhaval', 'GET', '/api/tasks?view=delegated')).some((x) => x.id === t.id));

  // Done: 100%, no longer waiting, the giver is told.
  const n0 = (await unread('dhaval')).length;
  const done = await call('ops1', 'PATCH', `/api/tasks/${t.id}`, { status: 'done' });
  assert.equal(done.progress, 100); assert.equal(done.waiting_on, null);
  assert.equal((await unread('dhaval')).length, n0 + 1);
  assert.ok((await call('ops1', 'GET', '/api/tasks?view=mine&status=closed')).some((x) => x.id === t.id));
  assert.equal((await call('ops1', 'GET', '/api/tasks?view=mine&overdue=false')).some((x) => x.id === t.id), false);
  await call('ops1', 'PATCH', `/api/tasks/${other.id}`, { status: 'cancelled' });
});

test('tickets: account opening and mapping types, files when raising, chat with files and tags', { skip }, async () => {
  const cats = await call('manoj', 'GET', '/api/tickets/categories');
  const open = cats.find((c) => c.code === 'account_opening');
  assert.ok(open && open.audience === 'operations');
  assert.ok(cats.some((c) => c.code === 'account_mapping' && c.name === 'Account mapping'));
  const t = await call('manoj', 'POST', '/api/tickets', { categoryId: open.id, subject: 'New account for the Desai family' });

  // Files added while raising the ticket don't send a second round of alerts.
  const unread = async (who) => (await call(who, 'GET', '/api/notifications')).items.filter((n) => !n.is_read).length;
  const watcher = (await call('manoj', 'GET', `/api/tickets/${t.id}`)).ticket.assigned_to;
  const who = Object.keys(users).find((k) => users[k].id === watcher);
  const before = who ? await unread(who) : 0;
  const fd = new FormData(); fd.append('file', new Blob(['%PDF-1.4 kyc'], { type: 'application/pdf' }), 'kyc.pdf');
  await call('manoj', 'POST', `/api/tickets/${t.id}/files?quiet=1`, fd);
  if (who) assert.equal(await unread(who), before, 'no alert for files sent with a new ticket');

  // Chat: text, a file with a caption, a file alone, a tag.
  await call('manoj', 'POST', `/api/tickets/${t.id}/comments`, { body: 'PAN attached below' });
  const m = new FormData();
  m.append('file', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), 'pan.png');
  m.append('body', 'Front side'); m.append('isInternal', 'false'); m.append('mentionIds', JSON.stringify([users.dhaval.id]));
  await call('manoj', 'POST', `/api/tickets/${t.id}/comments`, m);
  const alone = new FormData(); alone.append('file', new Blob(['a,b'], { type: 'text/csv' }), 'folios.csv');
  await call('manoj', 'POST', `/api/tickets/${t.id}/comments`, alone);
  const empty = await call('manoj', 'POST', `/api/tickets/${t.id}/comments`, { body: '  ' }, { raw: true });
  assert.equal(empty.status, 400);
  const bad = new FormData(); bad.append('file', new Blob(['<x>'], { type: 'text/html' }), 'x.html');
  assert.equal((await call('manoj', 'POST', `/api/tickets/${t.id}/comments`, bad, { raw: true })).status, 400);

  const d = await call('dhaval', 'GET', `/api/tickets/${t.id}`);
  const chat = d.comments.filter((c) => c.author_id === users.manoj.id);
  assert.equal(chat.length, 3);
  assert.equal(chat[1].file_name, 'pan.png'); assert.equal(chat[1].body, 'Front side'); assert.equal(chat[1].file_mime, 'image/png');
  assert.equal(chat[2].file_name, 'folios.csv'); assert.equal(chat[2].body, '');
  assert.equal(d.attachments.length, 3, 'chat files are listed with the ticket files');
  assert.ok(d.watchers.some((w) => w.id === users.dhaval.id), 'tagged people join the ticket');
  const notes = (await call('dhaval', 'GET', '/api/notifications')).items;
  assert.ok(notes.some((n) => /tagged you on/.test(n.title) && n.body === 'Front side'));
  // The tagged colleague can reply, and download the photo.
  await call('dhaval', 'POST', `/api/tickets/${t.id}/comments`, { body: 'Got it, checking.' });
  const img = await fetch(`${base}/api/tickets/${t.id}/files/${chat[1].file_id}`, { headers: { Authorization: `Bearer ${tokens.dhaval}` } });
  assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
});

test('tickets: only the people involved see a ticket; it can go to a chosen person in operations', { skip }, async () => {
  const u = await call('admin', 'POST', '/api/org/users', { username: 'ops2', fullName: 'Sandeep Rathod', role: 'ops_executive', tempPassword: 'Welcome12345' });
  users.ops2 = u;
  tokens.ops2 = (await call(null, 'POST', '/api/auth/login', { username: 'ops2', password: 'Welcome12345' })).token;
  tokens.ops2 = (await call('ops2', 'POST', '/api/auth/change-password', { currentPassword: 'Welcome12345', newPassword: 'ops2Pass12345' })).token;
  const cats = await call('manoj', 'GET', '/api/tickets/categories');
  const red = cats.find((c) => c.code === 'redemption');
  const inv = (await call('manoj', 'GET', '/api/investors?pageSize=1')).rows[0];

  // Raised to a chosen person in operations; someone outside operations can't take an ops request.
  const t = await call('manoj', 'POST', '/api/tickets', { categoryId: red.id, subject: 'Redeem for Sandeep', investorId: inv.id, assigneeId: users.ops2.id });
  assert.equal(t.assigned_to, users.ops2.id);
  const wrong = await call('manoj', 'POST', '/api/tickets', { categoryId: red.id, subject: 'To an RM', assigneeId: users.dhaval.id }, { raw: true });
  assert.equal(wrong.status, 400);

  const sees = async (who) => (await call(who, 'GET', '/api/tickets')).some((x) => x.id === t.id);
  assert.ok(await sees('manoj'), 'the raiser');
  assert.ok(await sees('ops2'), 'the person it is with');
  assert.ok(!(await sees('ops1')), 'another ops executive does not');
  assert.ok(!(await sees('dhaval')), 'an unrelated RM does not');
  assert.equal((await call('ops1', 'GET', `/api/tickets/${t.id}`, undefined, { raw: true })).status, 404);
  assert.ok(await sees('opsmgr'), 'the ops manager sees every ticket');
  assert.ok(await sees('admin'));

  // Tagged in → can see it. Handed over → the old owner keeps it.
  await call('manoj', 'POST', `/api/tickets/${t.id}/watchers`, { userIds: [users.dhaval.id] });
  assert.ok(await sees('dhaval'), 'tagged');
  await call('ops2', 'POST', `/api/tickets/${t.id}/assign`, { assigneeId: users.ops1.id });
  assert.ok(await sees('ops1')); assert.ok(await sees('ops2'), 'the person who handed it over still sees it');

  // A client's page lists only the tickets this person may open.
  const t2 = await call('ops1', 'POST', '/api/tickets', { categoryId: red.id, subject: 'Ops note for the client', investorId: inv.id, assigneeId: users.opsmgr.id });
  const page = await call('dhaval', 'GET', `/api/investors/${inv.id}`, undefined, { raw: true });
  if (page.status === 200) assert.ok(!page.body.tickets.some((x) => x.id === t2.id));
  const mine = await call('manoj', 'GET', `/api/investors/${inv.id}`);
  assert.ok(mine.tickets.some((x) => x.id === t2.id), 'the client\'s RM sees tickets about their client');
});

test('ops: request types go to named people; waiting on the RM pauses the SLA and the RM’s reply hands it back', { skip }, async () => {
  const cats = await call('admin', 'GET', '/api/tickets/categories');
  const red = cats.find((c) => c.code === 'redemption');
  const inv = (await call('manoj', 'GET', '/api/investors?pageSize=1')).rows[0];
  // Only ops people can handle a type; ops2 handles redemptions.
  assert.equal((await call('admin', 'PUT', `/api/tickets/categories/${red.id}/handlers`, { userIds: [users.dhaval.id] }, { raw: true })).status, 400);
  assert.equal((await call('manoj', 'PUT', `/api/tickets/categories/${red.id}/handlers`, { userIds: [users.ops2.id] }, { raw: true })).status, 403);
  await call('admin', 'PUT', `/api/tickets/categories/${red.id}/handlers`, { userIds: [users.ops2.id] });
  assert.deepEqual((await call('manoj', 'GET', '/api/tickets/handlers'))[red.id].map((u) => u.id), [users.ops2.id]);
  const t = await call('manoj', 'POST', '/api/tickets', { categoryId: red.id, subject: 'Redeem 50k', investorId: inv.id });
  assert.equal(t.assigned_to, users.ops2.id, 'goes to the person who handles the type');
  const other = cats.find((c) => c.audience !== 'anyone' && c.id !== red.id);
  const t2 = await call('manoj', 'POST', '/api/tickets', { categoryId: other.id, subject: 'Something else' });
  assert.ok([users.ops1.id, users.ops2.id].includes(t2.assigned_to), 'a type with no handlers goes to the team');

  // Waiting on the RM: a note is needed, the clock pauses, the RM is asked.
  assert.equal((await call('ops2', 'POST', `/api/tickets/${t.id}/transition`, { status: 'pending_rm' }, { raw: true })).status, 400);
  await call('ops2', 'POST', `/api/tickets/${t.id}/transition`, { status: 'in_progress' });
  await call('ops2', 'POST', `/api/tickets/${t.id}/transition`, { status: 'pending_rm', note: 'Need the signed redemption form' });
  const w = await call('ops2', 'GET', `/api/tickets/${t.id}`);
  assert.equal(w.ticket.status, 'pending_rm'); assert.ok(w.ticket.sla_paused_at, 'SLA clock paused');
  assert.ok((await call('manoj', 'GET', '/api/notifications')).items.some((n) => /waiting on you/.test(n.title)));
  assert.equal((await call('manoj', 'GET', '/api/tickets/summary')).waiting_on_me, 1);
  assert.ok((await call('manoj', 'GET', '/api/tickets?waitingOnMe=true')).some((x) => x.id === t.id));
  assert.equal((await call('dhaval', 'GET', '/api/tickets/summary')).waiting_on_me, 0);

  // The RM replies with the form: back to ops, clock running again with the pause added to the due time.
  await db.query(`UPDATE sangam.tickets SET sla_paused_at = now() - interval '3 hours' WHERE id = $1`, [t.id]);
  const fd = new FormData(); fd.append('file', new Blob(['%PDF-1.4 form'], { type: 'application/pdf' }), 'form.pdf'); fd.append('body', 'Signed form attached');
  await call('manoj', 'POST', `/api/tickets/${t.id}/comments`, fd);
  const back = await call('ops2', 'GET', `/api/tickets/${t.id}`);
  assert.equal(back.ticket.status, 'in_progress'); assert.equal(back.ticket.sla_paused_at, null);
  assert.ok(back.ticket.sla_paused_minutes >= 179);
  assert.ok(new Date(back.ticket.due_at) - new Date(w.ticket.due_at) >= 179 * 60000, 'due date moved by the wait');
  assert.ok((await call('ops2', 'GET', '/api/notifications')).items.some((n) => /back with operations/.test(n.title)));
  assert.equal((await call('manoj', 'GET', '/api/tickets/summary')).waiting_on_me, 0);
  await call('admin', 'PUT', `/api/tickets/categories/${red.id}/handlers`, { userIds: [] });
});

test('ops to-do: steps move progress, repeats line up the next one, hand over to a teammate, team board, search', { skip }, async () => {
  const due = new Date(Date.now() + 86400e3).toISOString();
  const t = await call('ops1', 'POST', '/api/tasks', { title: 'Month-end folio reconciliation', dueAt: due, repeat: 'monthly',
    steps: ['Download CAMS file', 'Match folios', 'Send mismatches to RMs'], givenBy: users.opsmgr.id });
  let d = await call('ops1', 'GET', `/api/tasks/${t.id}`);
  assert.equal(d.steps.length, 3); assert.equal(d.repeat, 'monthly'); assert.equal(d.steps_total, 3);
  let r = await call('ops1', 'PATCH', `/api/tasks/${t.id}/steps/${d.steps[0].id}`, { done: true });
  assert.equal(r.progress, 33); assert.equal(r.status, 'in_progress');
  await call('ops1', 'POST', `/api/tasks/${t.id}/steps`, { titles: ['File the report'] });
  d = await call('ops1', 'GET', `/api/tasks/${t.id}`);
  assert.equal(d.progress, 25, 'a new step changes the share done');
  for (const s of d.steps.filter((x) => !x.done_at)) r = await call('ops1', 'PATCH', `/api/tasks/${t.id}/steps/${s.id}`, { done: true });
  assert.equal(r.status, 'done', 'ticking the last step finishes the task');
  assert.ok(r.next_due_at, 'the next month’s copy is lined up');
  const next = (await call('ops1', 'GET', '/api/tasks')).find((x) => x.title === 'Month-end folio reconciliation');
  assert.ok(next && next.id !== t.id && next.repeat === 'monthly' && next.steps_total === 4 && next.steps_done === 0);
  assert.ok(new Date(next.due_at) > new Date(due));
  // Finishing the same occurrence again never makes a second copy.
  await call('ops1', 'PATCH', `/api/tasks/${t.id}`, { status: 'in_progress' });
  await call('ops1', 'PATCH', `/api/tasks/${t.id}`, { status: 'done' });
  assert.equal((await call('ops1', 'GET', '/api/tasks')).filter((x) => x.title === 'Month-end folio reconciliation').length, 1);

  // Linked to a client and a ticket; found by search.
  const inv = (await call('ops1', 'GET', '/api/investors?pageSize=1')).rows[0];
  const tk = (await call('ops1', 'GET', '/api/tickets?view=active'))[0];
  await call('ops1', 'PATCH', `/api/tasks/${next.id}`, { investorId: inv.id, ...(tk ? { ticketId: tk.id } : {}) });
  const found = await call('ops1', 'GET', `/api/tasks?q=${encodeURIComponent(inv.name.slice(0, 6))}`);
  assert.ok(found.some((x) => x.id === next.id && x.investor_id === inv.id));
  if (tk) assert.equal(found.find((x) => x.id === next.id).ticket_number, tk.number);

  // Hand over to a teammate (ops → ops), who is told; not to an RM.
  assert.equal((await call('ops1', 'PATCH', `/api/tasks/${next.id}`, { assignedTo: users.manoj.id }, { raw: true })).status, 403);
  await call('ops1', 'PATCH', `/api/tasks/${next.id}`, { assignedTo: users.ops2.id });
  assert.ok((await call('ops2', 'GET', '/api/notifications')).items.some((n) => /passed you a task/.test(n.title)));
  assert.ok((await call('ops2', 'GET', '/api/tasks')).some((x) => x.id === next.id));

  // Team board: the ops manager only.
  assert.equal((await call('ops1', 'GET', '/api/tasks/board', undefined, { raw: true })).status, 403);
  const board = await call('opsmgr', 'GET', '/api/tasks/board');
  const two = board.find((p) => p.id === users.ops2.id);
  assert.ok(two.open >= 1); assert.ok(board.find((p) => p.id === users.ops1.id).done_week >= 1);
});

test('transactions: both halves load, nothing twice, RMs see their own, totals and undo', { skip }, async () => {
  const [a] = (await call('manoj', 'GET', '/api/investors?pageSize=1')).rows;
  const [b] = (await call('dhaval', 'GET', '/api/investors?pageSize=1')).rows;
  const book = (side, dateCol, rows) => {
    const head = ['Sr. No.', 'Trxn Mode', 'Partner/Employee', 'Group', 'Investor', 'Type', dateCol, 'Folio No', 'Scheme', 'ISIN', 'NAV(₹)', 'Units', 'Amount(₹)', 'Post Date'];
    const ws = XLSX.utils.aoa_to_sheet([['Processed Transaction Detail Report ( 01-11-2026 To 30-11-2026 ) | Trxn Date Wise'], [], [side], head,
      ...rows.map((r, i) => [i + 1, 'NE', 'X', r[0].household || r[0].name, r[0].name, r[1], r[2], 'F1', r[3], 'INF', 10, r[4] / 10, r[4], r[2]])]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xls' });
  };
  const sell = book('Redemption, SWP, STP & Switch Out', 'Redemption Date', [
    [a, 'RED', '10-11-2026', 'Fund A', 250000], [a, 'SWP', '15-11-2026', 'Fund A', 10000], [b, 'RED', '12-11-2026', 'Fund B', 90000],
    [a, 'SWO (STP)', '07-11-2026', 'Fund C', 20000]]);
  const up = await upload('admin', sell, 'Processed_Transaction_Detail_Report_red.xls');
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.equal(up.body.kind, 'txn_report'); assert.equal(up.body.summary.side, 'redemption'); assert.equal(up.body.summary.matched, 4);
  const c1 = await call('admin', 'POST', `/api/transactions/batches/${up.body.id}/commit`);
  assert.equal(c1.inserted, 4);
  // The same rows in another file are not loaded again.
  const again = await upload('admin', book('Redemption, SWP, STP & Switch Out', 'Redemption Date', [[a, 'RED', '10-11-2026', 'Fund A', 250000], [b, 'SWP', '20-11-2026', 'Fund B', 5000]]), 'red2.xls');
  assert.equal(again.body.summary.alreadyLoaded, 1);
  const c2 = await call('admin', 'POST', `/api/transactions/batches/${again.body.id}/commit`);
  assert.equal(c2.inserted, 1); assert.equal(c2.skipped, 1);

  const range = 'from=2026-11-01&to=2026-11-30';
  const all = await call('admin', 'GET', `/api/transactions/summary?${range}`);
  const k = Object.fromEntries(all.kinds.map((x) => [x.kind, x]));
  assert.equal(k.redemption.amount, 340000); assert.equal(k.swp.amount, 15000); assert.equal(k.stp_out.amount, 20000);
  assert.equal(all.totals.withdrawn, 355000, 'STP and switches move money between funds; they are not withdrawals');
  const mine = await call('manoj', 'GET', `/api/transactions/summary?${range}`);
  assert.equal(Object.fromEntries(mine.kinds.map((x) => [x.kind, x])).redemption.amount, 250000, 'an RM sees only their clients');
  assert.equal(mine.byRm.length, 1);
  const rows = await call('manoj', 'GET', `/api/transactions?${range}&kind=redemption,swp`);
  assert.equal(rows.total, 2); assert.ok(rows.rows.every((r) => r.investor_id === a.id));
  const x = await fetch(`${base}/api/transactions/export.xlsx?${range}`, { headers: { Authorization: `Bearer ${tokens.admin}` } });
  assert.equal(x.status, 200);
  const sheet = XLSX.read(Buffer.from(await x.arrayBuffer()), { type: 'buffer' });
  assert.equal(XLSX.utils.sheet_to_json(sheet.Sheets[sheet.SheetNames[0]]).length, 5);

  // Undo the first file: its rows go, the second file's own row stays.
  await call('admin', 'POST', `/api/transactions/batches/${up.body.id}/revert`);
  assert.equal((await call('admin', 'GET', `/api/transactions?${range}`)).total, 1);
  assert.equal((await call('manoj', 'POST', `/api/transactions/batches/${again.body.id}/revert`, undefined, { raw: true })).status, 403);
});

test('clients: SIP AUM % of the MF book is listed, sortable and exported', { skip }, async () => {
  const r = await call('admin', 'GET', '/api/investors?sort=sip_pct&pageSize=5');
  const withSip = r.rows.filter((x) => x.sip_pct !== null);
  assert.ok(withSip.length > 0);
  for (const x of withSip) assert.ok(Math.abs(x.sip_pct - (100 * x.sip_aum) / x.mf_aum) < 0.06);
  for (let i = 1; i < withSip.length; i++) assert.ok(withSip[i - 1].sip_pct >= withSip[i].sip_pct);
});

test('sip bounces: daily uploads of just yesterday add up; an earlier unpaid bounce stays listed', { skip: skipReports }, async () => {
  const XLSX = require('xlsx');
  const [inv] = (await db.query(`SELECT id, name, ucc[1] AS ucc FROM sangam.investors
     WHERE in_latest_feed AND array_length(ucc, 1) > 0 AND owner_user_id IS NOT NULL ORDER BY name DESC LIMIT 1`)).rows;
  const head = ['NJ Trxn ID', 'Transaction Date', 'Trxn Type', 'Investor', 'Client Code ( UCC )', 'Scheme', 'Investment Amt', 'Trxn Status', 'Actual Status', 'Reason'];
  const row = (id, d, scheme, ok) => [id, d, 'Purchase(SIP)', inv.name, inv.ucc, scheme, 2500, ok ? 'PROCESSED' : 'CANCELED', ok ? 'Processed' : 'Cancelled', ok ? '-' : 'BALANCE INSUFFICIENT'];
  const load = async (rows, name) => {
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), 'S');
    const up = await upload('admin', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), name);
    assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
    await call('admin', 'POST', `/api/sips/batches/${up.body.id}/commit`);
    return up.body;
  };
  const listed = async () => (await call('admin', 'GET', '/api/sips/bounces')).rows.some((x) => x.id === inv.id);
  const open = async () => (await db.query(`SELECT count(*)::int AS n FROM sangam.opportunities WHERE type = 'SIP_BOUNCE'
     AND investor_id = $1 AND status IN ('open','in_progress')`, [inv.id])).rows[0].n;
  const d1 = await load([row('95001', '20/12/2026', 'Fund X - Gr', false)], 'sip_day1.xlsx');
  assert.ok(await listed()); assert.equal(await open(), 1);
  // Next day's file has only that day's debits (another fund went through): the earlier bounce is still there.
  const d2 = await load([row('95002', '21/12/2026', 'Fund Y - Gr', true)], 'sip_day2.xlsx');
  await require('../src/jobs/tasks').sipRecoveries();
  assert.ok(await listed(), 'still on the Bounces page'); assert.equal(await open(), 1, 'still on Today and Actions');
  const ov = await call('admin', 'GET', '/api/sips/overview');
  assert.ok(ov.period.from <= '2026-12-20' && ov.period.to >= '2026-12-21', 'the window spans both days');
  await call('admin', 'POST', `/api/sips/batches/${d2.id}/revert`);
  await call('admin', 'POST', `/api/sips/batches/${d1.id}/revert`);
});

test('transactions: one NJ file with both sheets; RED and SWO are told apart into SWP, STP out, switches and redemptions', { skip }, async () => {
  const [a] = (await call('manoj', 'GET', '/api/investors?pageSize=1')).rows;
  await db.query('UPDATE sangam.investors SET swp_count = 1, swp_amount = 5000 WHERE id = $1', [a.id]);
  const sheet = (side, head, rows) => XLSX.utils.aoa_to_sheet([['Processed Transaction Detail Report ( 01-10-2026 To 31-10-2026 ) | Trxn Date Wise'], [], [side], head,
    ...rows.map((r, i) => [i + 1, 'NE', 'X', a.name, a.name, r[0], r[1], 'F9', r[2], 'INF9', 10, r[3] / 10, r[3], r[1]])]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet('IPO,PIP,SIP,TIN,STP,Dividend Reinvest & Switch In',
    ['Sr. No.', 'Trxn Mode', 'Partner/Employee', 'Group', 'Investor', 'Type', 'Purchase Date', 'Folio No/Demat A/C', 'Scheme', 'ISIN', 'NAV(₹)', 'Purchase units', 'Inv. Amount(₹)', 'Post Date'],
    [['SWI (STP)', '06-10-2026', 'Equity Fund', 2000], ['SWI', '09-10-2026', 'Other Fund', 30000]]), 'Purchase Report 1');
  XLSX.utils.book_append_sheet(wb, sheet('Redemption & Switch Out',
    ['Sr. No.', 'Trxn Mode', 'Partner/Employee', 'Group', 'Investor', 'Type', 'Redemption Date', 'Folio No/Demat A/C', 'Scheme', 'ISIN', 'NAV(₹)', 'No. of Units', 'Amount(₹)', 'Post Date'],
    [['SWO', '05-10-2026', 'Liquid Fund', 2000], ['SWO', '09-10-2026', 'Debt Fund', 30010], ['RED', '07-10-2026', 'Hybrid Fund', 4980], ['RED', '20-10-2026', 'Hybrid Fund', 200000]]), 'Redemption Report');
  const up = await upload('admin', XLSX.write(wb, { type: 'buffer', bookType: 'xls' }), 'Processed_Transaction_Detail_Report_both.xls');
  assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
  assert.equal(up.body.summary.side, 'both'); assert.equal(up.body.summary.rows, 6);
  const c = await call('admin', 'POST', `/api/transactions/batches/${up.body.id}/commit`);
  assert.equal(c.inserted, 6);
  const k = Object.fromEntries((await call('admin', 'GET', '/api/transactions/summary?from=2026-10-01&to=2026-10-31')).kinds.map((x) => [x.kind, x]));
  assert.equal(k.stp_out?.amount, 2000, 'the SWO before an STP-in of the same amount is the STP out-leg');
  assert.equal(k.switch_out?.amount, 30010, 'a switch is a switch');
  assert.equal(k.swp?.amount, 4980, 'a small redemption by a client with a live SWP is an SWP instalment');
  assert.equal(k.redemption?.amount, 200000, 'a big one is a redemption');
  // Loading the same file again is allowed and adds nothing.
  const again = await upload('admin', XLSX.write(wb, { type: 'buffer', bookType: 'xls' }), 'again.xls');
  assert.equal(again.status, 201); assert.equal(again.body.summary.alreadyLoaded, 6);
  await call('admin', 'POST', `/api/transactions/batches/${again.body.id}/discard`);
  await call('admin', 'POST', `/api/transactions/batches/${up.body.id}/revert`);
});

test('sip history: loading last year’s report after this month’s raises no follow-ups for old bounces', { skip: skipReports }, async () => {
  const XLSX = require('xlsx');
  const [inv] = (await db.query(`SELECT id, name, ucc[1] AS ucc FROM sangam.investors
     WHERE in_latest_feed AND array_length(ucc, 1) > 0 AND owner_user_id IS NOT NULL ORDER BY name LIMIT 1 OFFSET 3`)).rows;
  const head = ['NJ Trxn ID', 'Transaction Date', 'Trxn Type', 'Investor', 'Client Code ( UCC )', 'Scheme', 'Investment Amt', 'Trxn Status', 'Actual Status', 'Reason'];
  const load = async (rows, name) => {
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), 'S');
    const up = await upload('admin', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), name);
    assert.equal(up.status, 201, JSON.stringify(up.body).slice(0, 300));
    return [up.body, await call('admin', 'POST', `/api/sips/batches/${up.body.id}/commit`)];
  };
  const open = async () => (await db.query(`SELECT count(*)::int AS n FROM sangam.opportunities WHERE type = 'SIP_BOUNCE'
     AND investor_id = $1 AND status IN ('open','in_progress')`, [inv.id])).rows[0].n;
  const [now] = await load([['96001', '20/12/2026', 'Purchase(SIP)', inv.name, inv.ucc, 'Fund Z - Gr', 1000, 'PROCESSED', 'Processed', '-']], 'sip_now.xlsx');
  const [old, res] = await load([['96002', '10/03/2026', 'Purchase(SIP)', inv.name, inv.ucc, 'Fund Z - Gr', 1000, 'CANCELED', 'Cancelled', 'BALANCE INSUFFICIENT']], 'sip_march.xlsx');
  assert.equal(res.actions.created || 0, 0); assert.equal(await open(), 0, 'no follow-up for a March bounce');
  assert.ok(!(await call('admin', 'GET', '/api/sips/bounces')).rows.some((x) => x.id === inv.id));
  await call('admin', 'POST', `/api/sips/batches/${old.id}/revert`);
  await call('admin', 'POST', `/api/sips/batches/${now.id}/revert`);
});

test('transactions insights: money-in sources, new / running / stepped-up / stopped SIPs, new clients, top funds', { skip }, async () => {
  const [a, b] = (await call('admin', 'GET', '/api/investors?pageSize=2')).rows;
  const head = ['Sr. No.', 'Trxn Mode', 'Partner/Employee', 'Group', 'Investor', 'Type', 'Purchase Date', 'Folio No/Demat A/C', 'Scheme', 'ISIN', 'NAV(₹)', 'Purchase units', 'Inv. Amount(₹)', 'Post Date'];
  const rows = [
    [a, 'PIP (SIP)', '05-01-2030', 'F1', 'Fund A', 1000], [a, 'PIP (SIP)', '05-02-2030', 'F1', 'Fund A', 1000], [a, 'PIP (SIP)', '05-03-2030', 'F1', 'Fund A', 2000], // runs, stepped up
    [a, 'PIP (SIP)', '06-01-2030', 'F2', 'Fund B', 500], [a, 'PIP (SIP)', '06-02-2030', 'F2', 'Fund B', 500],                                               // stops in Feb
    [b, 'PIP (SIP)', '10-03-2030', 'F3', 'Fund C', 3000], [b, 'PIP', '12-03-2030', 'F3', 'Fund C', 50000],                                                    // new client, new SIP
    [a, 'SWI (STP)', '15-03-2030', 'F1', 'Fund A', 7000],
  ];
  const ws = XLSX.utils.aoa_to_sheet([['Processed Transaction Detail Report ( 01-01-2030 To 31-05-2030 ) | Trxn Date Wise'], [], ['IPO,PIP,SIP,TIN,STP,Dividend Reinvest & Switch In'], head,
    ...rows.map((r, i) => [i + 1, 'NE', 'X', r[0].name, r[0].name, r[1], r[2], r[3], r[4], 'INF', 10, r[5] / 10, r[5], r[2]])]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Purchase Report 1');
  const up = await upload('admin', XLSX.write(wb, { type: 'buffer', bookType: 'xls' }), 'insights.xls');
  await call('admin', 'POST', `/api/transactions/batches/${up.body.id}/commit`);
  // Nothing loaded after March for these, so "loaded until" must reach past the 40-day gap: add a later row elsewhere.
  const later = XLSX.utils.aoa_to_sheet([['Processed Transaction Detail Report ( 01-05-2030 To 31-05-2030 ) | Trxn Date Wise'], [], ['IPO,PIP,SIP,TIN,STP,Dividend Reinvest & Switch In'], head,
    [1, 'NE', 'X', b.name, b.name, 'PIP (SIP)', '10-05-2030', 'F3', 'Fund C', 'INF', 10, 300, 3000, '10-05-2030'],
    [2, 'NE', 'X', a.name, a.name, 'PIP (SIP)', '05-04-2030', 'F1', 'Fund A', 'INF', 10, 200, 2000, '05-04-2030']]);
  const wb2 = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2, later, 'Purchase Report 1');
  const up2 = await upload('admin', XLSX.write(wb2, { type: 'buffer', bookType: 'xls' }), 'insights2.xls');
  await call('admin', 'POST', `/api/transactions/batches/${up2.body.id}/commit`);

  const d = await call('admin', 'GET', '/api/transactions/insights?from=2030-02-01&to=2030-03-31');
  const src = Object.fromEntries(d.money.sources.map((x) => [x.kind, x]));
  assert.equal(src.sip.amount, 1000 + 2000 + 500 + 3000); assert.equal(src.lumpsum.amount, 50000); assert.equal(src.stp_in.amount, 7000);
  assert.equal(d.money.freshClients, 2);
  assert.equal(d.sips.new_n, 1, 'Fund C started in March'); assert.equal(d.sips.new_amt, 3000);
  assert.equal(d.sips.running_n, 2, 'Fund A and Fund B were running before February');
  assert.equal(d.sips.stepped_n, 1); assert.equal(d.sips.stepped_amt, 1000);
  assert.equal(d.sips.stopped_n, 1, 'Fund B: last paid in February, nothing for 40+ days'); assert.equal(d.sips.stopped_amt, 500);
  assert.equal(d.clients.new_n, 1); assert.equal(d.clients.new_amt, 53000);
  assert.equal(d.funds.into[0].scheme, 'Fund C');
  assert.equal(d.clients.topLumpsum[0].amount, 50000);
  // Deeper analysis tabs.
  const q = '?from=2030-02-01&to=2030-03-31';
  const t = await call('admin', 'GET', `/api/transactions/deep/trends${q}`);
  assert.equal(t.now.fresh, 56500); assert.equal(t.now.sip, 6500); assert.equal(t.now.out, 0);
  assert.equal(t.lastYear.fresh, 0, 'nothing loaded a year earlier');
  assert.equal(t.days.find((x) => x.d === 10).amount, 3000);
  const f = await call('admin', 'GET', `/api/transactions/deep/funds${q}`);
  assert.equal(f.categories.reduce((s2, c) => s2 + c.fresh, 0), 56500);
  assert.equal(f.categories.find((c) => c.moved > 0)?.moved, 7000);
  const c = await call('admin', 'GET', '/api/transactions/deep/cohorts');
  assert.ok(Array.isArray(c.cohorts) && Array.isArray(c.lifetimes));
  const bh = await call('admin', 'GET', `/api/transactions/deep/behaviour${q}`);
  assert.equal(bh.exits.length, 4); assert.equal(bh.rms.reduce((s2, r) => s2 + r.fresh, 0), 56500);
  assert.equal((await call('admin', 'GET', '/api/transactions/deep/nope', undefined, { raw: true })).status, 404);
  await call('admin', 'POST', `/api/transactions/batches/${up2.body.id}/revert`);
  await call('admin', 'POST', `/api/transactions/batches/${up.body.id}/revert`);
});

test('deeper analytics: SIP analysis, segments, momentum, ops, leads and cross-sell by size', { skip }, async () => {
  const sa = await call('admin', 'GET', '/api/sips/analysis');
  assert.ok('totals' in sa && Array.isArray(sa.months) && Array.isArray(sa.repeat) && sa.sizes.length === 6);
  if (sa.span) {
    assert.equal(sa.months.reduce((s, m) => s + m.total, 0), sa.totals.total);
    for (const r of sa.repeat) assert.ok(r.bounces >= 2);
  }
  // An RM sees only their own book.
  const mine = await call('manoj', 'GET', '/api/sips/analysis');
  assert.ok(mine.totals.total <= sa.totals.total);
  assert.ok(mine.rms.every((r) => r.id === users.manoj.id));
  const sg = await call('admin', 'GET', '/api/insights/segments');
  assert.equal(sg.bands.length, 6); assert.equal(sg.contact.length, 5);
  const { rows: [b] } = await db.query(`SELECT count(*)::int AS n FROM sangam.investors WHERE in_latest_feed AND total_aum > 0`);
  assert.equal(sg.bands.reduce((s, r) => s + r.n, 0), b.n, 'every client sits in exactly one size band');
  for (const r of sg.dormant.rows) assert.ok(r.aum >= sg.dormant.minAum);
  const mo = await call('admin', 'GET', '/api/analytics/momentum');
  assert.ok(Array.isArray(mo.reports) && Array.isArray(mo.rms));
  assert.equal((await call('manoj', 'GET', '/api/analytics/momentum', undefined, { raw: true })).status, 403);
  const od = await call('admin', 'GET', '/api/analytics/ops-deep');
  assert.equal(od.weeks.length, 12);
  const la = await call('manoj', 'GET', '/api/leads/analysis');
  assert.ok(Array.isArray(la.sources) && Array.isArray(la.stuck));
  const xs = await call('admin', 'GET', '/api/crosssell/bands');
  assert.equal(xs.bands.length, 4);
  for (const c of xs.cells) assert.ok(c.holds <= c.profiled);
});
