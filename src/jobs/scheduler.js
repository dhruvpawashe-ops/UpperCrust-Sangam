'use strict';
// Tiny in-process scheduler. A Postgres advisory lock makes sure only one
// app instance runs a job at a time, and job_runs records the last run.
const db = require('../db/pool');
const jobs = require('./tasks');

const SCHEDULE = [
  { name: 'ticketSla',         everyMin: 10 },
  { name: 'autoCloseTickets',  everyMin: 60 },
  { name: 'overdueTasks',      everyMin: 60 },
  { name: 'expireStaleAlerts', everyMin: 360 },
  { name: 'dailyEngine',       dailyAtIST: '06:30' },
  { name: 'dailyDigest',       dailyAtIST: '08:45' },
  { name: 'quarterlyCoverageReminder', dailyAtIST: '09:15' },
  { name: 'closeContests',     dailyAtIST: '00:20' },
  { name: 'milestonesDaily',   dailyAtIST: '09:00' },
  { name: 'sipRecoveries',     everyMin: 60 },  // keeps Today, Actions and SIPs → Bounces in step
];

const LOCK_BASE = 7_302_000;
const istNow = () => new Date(Date.now() + 5.5 * 3600 * 1000);

async function due(job) {
  const { rows: [r] } = await db.query('SELECT last_run_at FROM job_runs WHERE name = $1', [job.name]);
  const last = r ? new Date(r.last_run_at) : null;
  if (job.everyMin) return !last || Date.now() - last >= job.everyMin * 60_000;
  const now = istNow();
  const [hh, mm] = job.dailyAtIST.split(':').map(Number);
  const todayAt = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hh, mm) - 5.5 * 3600 * 1000;
  return Date.now() >= todayAt && (!last || last.getTime() < todayAt);
}

async function runOne(job, i) {
  const client = await db.getPool().connect();
  try {
    const { rows: [l] } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_BASE + i]);
    if (!l.ok) return;
    try {
      if (!(await due(job))) return;
      const result = await jobs[job.name]();
      await db.query(
        `INSERT INTO job_runs (name, last_run_at, last_result) VALUES ($1, now(), $2)
         ON CONFLICT (name) DO UPDATE SET last_run_at = now(), last_result = EXCLUDED.last_result`,
        [job.name, JSON.stringify(result || {})]);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_BASE + i]);
    }
  } catch (e) {
    console.error(`[jobs] ${job.name} failed:`, e.message);
  } finally {
    client.release();
  }
}

let timer;
function start() {
  const tick = async () => { for (const [i, j] of SCHEDULE.entries()) await runOne(j, i); };
  timer = setInterval(tick, 60_000);
  setTimeout(tick, 5_000);
}
const stop = () => clearInterval(timer);

module.exports = { start, stop, SCHEDULE };
