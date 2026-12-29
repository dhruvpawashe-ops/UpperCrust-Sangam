'use strict';
// Turns NJ "Partner/Employee" text into people, automatically.
//   "UpperCrust Wealth Manoj Rohit"  → Manoj Rohit
//   "Khandelwal Monika" + "Monika Khandelwal" → one person
//   "Sureshkumar Solanki Godhra"     → Sureshkumar Solanki, Godhra branch
//   "MyAdvisor Godhra Branch"        → a team member called MyAdvisor Godhra, Godhra branch (not a house account)
//   "Uppercrust Wealth Private Limited" → house account (no RM)
const crypto = require('crypto');
const pw = require('../auth/password');
const business = require('../../config/business');

const NOISE = new Set(['uppercrust', 'wealth', 'associates', 'associate']);
const BRANCH_WORDS = { godhra: 'Godhra' };
const HOUSE_RE = /\b(private limited|pvt|ltd|limited|llp|branch)\b/i;
// NJ codes that look like an office but are one of our people, by their words (any order, any case).
const PEOPLE = { 'branch godhra myadvisor': { name: 'MyAdvisor Godhra', branch: 'Godhra' } };

const words = (s) => String(s).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
const personKey = (fullName) => [...words(fullName)].sort().join(' ');
const title = (w) => w.charAt(0).toUpperCase() + w.slice(1);

function analyse(display) {
  const raw = words(display);
  const known = PEOPLE[[...raw].sort().join(' ')];
  if (known) return { house: false, branch: known.branch, name: known.name, key: personKey(known.name) };
  const branch = raw.map((w) => BRANCH_WORDS[w]).find(Boolean) || null;
  if (HOUSE_RE.test(display)) return { house: true, branch };
  const name = raw.filter((w) => !NOISE.has(w) && !BRANCH_WORDS[w]);
  if (!name.length) return { house: true, branch };
  return { house: false, branch, name: name.map(title).join(' '), key: [...name].sort().join(' ') };
}

async function ensureBranch(c, name) {
  const { rows: [b] } = await c.query(
    `INSERT INTO branches (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [name]);
  return b.id;
}

async function uniqueUsername(c, fullName) {
  const w = words(fullName);
  const at = `@${business.loginDomain}`;
  const tries = [w[0], w.slice(0, 2).join('.'), w.join('.')].filter(Boolean).map((x) => `${x}${at}`);
  const taken = async (u) => (await c.query('SELECT 1 FROM users WHERE lower(username) = $1', [u])).rowCount > 0;
  for (const u of tries) if (!(await taken(u))) return u; // eslint-disable-line no-await-in-loop
  let n = 2; while (await taken(`${w[0]}${n}${at}`)) n += 1; // eslint-disable-line no-await-in-loop
  return `${w[0]}${n}${at}`;
}

/**
 * Links every unlinked NJ code to a person (creating RM logins when needed) and moves
 * the clients, open actions and tickets under those codes. Safe to run any number of times.
 */
async function autoLink(c) {
  const { rows: codes } = await c.query(
    `SELECT r.code, r.display_code, count(i.id)::int AS n FROM rm_codes r
       LEFT JOIN investors i ON i.rm_code = r.code
      WHERE r.user_id IS NULL AND NOT r.is_house GROUP BY r.code ORDER BY n DESC`);
  if (!codes.length) return { linked: 0, created: 0, house: 0 };
  const { rows: users } = await c.query(`SELECT id, full_name, branch_id FROM users WHERE is_active`);
  const byKey = new Map(users.map((u) => [personKey(u.full_name), u]));
  const hoBranch = await ensureBranch(c, 'Head Office');
  let linked = 0; let created = 0; let house = 0;

  for (const code of codes) {
    const a = analyse(code.display_code);
    if (a.house) {
      await c.query('UPDATE rm_codes SET is_house = true, auto_linked = true, updated_at = now() WHERE code = $1', [code.code]);
      house += 1;
      continue;
    }
    let user = byKey.get(a.key);
    if (!user) {
      const branchId = a.branch ? await ensureBranch(c, a.branch) : hoBranch;
      const secret = crypto.randomBytes(24).toString('base64url'); // unknown to anyone; admin issues a password later
      const { rows: [u] } = await c.query(
        `INSERT INTO users (username, full_name, role, branch_id, password_hash, must_change_password, auto_created)
         VALUES ($1,$2,'rm',$3,$4,true,true) RETURNING id, full_name, branch_id`,
        [await uniqueUsername(c, a.name), a.name, branchId, await pw.hash(secret)]);
      user = u; byKey.set(a.key, u); created += 1;
    }
    await c.query('UPDATE rm_codes SET user_id = $2, auto_linked = true, updated_at = now() WHERE code = $1', [code.code, user.id]);
    linked += 1;
  }

  // Move ownership for everything under the newly linked codes.
  await c.query(
    `UPDATE investors i SET owner_user_id = r.user_id, branch_id = u.branch_id, updated_at = now()
       FROM rm_codes r LEFT JOIN users u ON u.id = r.user_id
      WHERE i.rm_code = r.code AND i.owner_user_id IS DISTINCT FROM r.user_id AND i.owner_override IS NULL`);
  await c.query(
    `UPDATE opportunities o SET owner_user_id = i.owner_user_id, updated_at = now()
       FROM investors i WHERE o.investor_id = i.id AND o.status IN ('open','in_progress')
        AND o.owner_user_id IS DISTINCT FROM i.owner_user_id`);
  await c.query(
    `UPDATE tickets t SET rm_user_id = i.owner_user_id FROM investors i
      WHERE t.investor_id = i.id AND t.status NOT IN ('closed','cancelled') AND t.rm_user_id IS DISTINCT FROM i.owner_user_id`);
  await c.query(
    `UPDATE investor_snapshots s SET owner_user_id = i.owner_user_id FROM investors i
      WHERE s.investor_id = i.id AND s.owner_user_id IS NULL AND i.owner_user_id IS NOT NULL`);
  return { linked, created, house };
}

module.exports = { autoLink, analyse };
