# Sangam v3 — UpperCrust Wealth

CRM, sales engine and service desk for the mutual fund distribution business.
Runs on **Railway** (Node 20+) with **Supabase Postgres**. Data comes from NJ's
**Business Insight Report – Financial Year Wise** (.xls), uploaded weekly.

## What it does

| Area | What people get |
|---|---|
| **Command centre** (head, admin) | One screen for the whole business: book, SIP, net sales, quarterly coverage, open service requests, overdue actions, RM performance table, live contests, service-desk SLA, live activity feed |
| **Activity log** (head, management) | Every interaction, quarterly review, ticket update, conversion, lead, NJ import and contest — who did it and when — filterable by person, type and period |
| **Contests** | Head launches competitions on new SIPs, lumpsum, net sales, new accounts, AUM growth, reviews, interactions or conversions, with dates, optional per-RM target and prize. RMs see their rank, value, progress to target and the leaderboard. Standings come from NJ reports + Sangam records; contests close themselves at the end date and announce winners |
| **My performance** | Each RM's results for this/last month, this/last quarter, FY to date, last 30/90 days or a custom range — compared with the previous period, the team average and their rank. Managers and the head can open any RM |
| **Today** (everyone) | Book of business, what changed since the last report, the RM's most important calls, tasks due |
| **To-do** (sales) | Auto-generated, prioritised to-do list per RM from every NJ report: goal gaps, AUM with no SIP, SIP top-ups, win-backs, ELSS season, reviews due for Platinum/Gold, low XIRR, E-Wealth activation, plus alerts for SIP stopped / reduced and large redemptions. Items **close themselves** when the next report proves it happened |
| **Investors / Families** | 360° view: metrics, history across reports, change log, actions, interactions, tickets, tasks, family members, CRM-owned profile (PAN/mobile/email **encrypted**) |
| **Quarterly reviews** (sales) | Every invested client must be met once a quarter (Indian FY quarters). RM opens the client, fills a short questionnaire (discussion, life changes, 12-month cash needs, risk check, satisfaction 1–5, fresh money, concerns, referrals, next steps) and marks Yes/No for 12 products. Family members present are counted too. Coverage by RM, pending list largest-first, days left. Management spot-checks and marks reviews verified or flagged. Unhappy clients / complaints alert the RM's manager. Full history stays with the client, so a new RM sees everything |
| **Cross-sell** (sales) | Built from the product checklists: for each product, who doesn't have it, who is interested, who hasn't been asked yet. Filter by RM and tier, download CSV. "Interested" answers become actions on the RM's list and close themselves when a later review says the client now has it |
| **Interactions** | Calls, meetings, WhatsApp, email, reviews — with outcome and optional follow-up task |
| **Tasks** | Assign, due dates, reminders; overdue tasks escalate to the manager after 48 h |
| **Leads** | Pipeline board: new → contacted → meeting → proposal → won/lost (reason required) |
| **Service requests** (ops) | Every client request is a ticket (`SR-1001`…) with type, SLA, auto-assignment to the least-loaded ops person, internal notes, status flow, SLA pause while waiting on client, auto-escalation at breach and at 2× SLA, RM confirmation to close (auto-close after 72 h) |
| **Team** (managers) | Per RM: book, SIP, net sales, open/overdue/untouched actions, conversions, interactions, key-client review coverage, a transparent discipline score |
| **Targets** | Monthly targets; sales actuals are computed from NJ reports, never typed in |
| **Operations** | SLA compliance, response/resolution times, load and breaches per person |
| **NJ imports** | Two-step upload (check → load); every column reconciled to the report's own Total row; dated snapshots; undo latest import |
| **Audit trail** | Every change, sign-in, PAN reveal, import — immutable |

### Roles
`admin` · `head` (business head: sees everything, command centre, activity log, launches contests, verifies reviews, sets targets — no user admin or import undo) · `management` (firm-wide view, targets, activity log) · `branch_manager` (own branch) · `rm` (own clients only) ·
`ops_manager` (service desk, assignments, imports) · `ops_executive` (works tickets).
Access is enforced on the server in every query, not just hidden in the UI.

### Safeguards for critical data
- Import is **all-or-nothing** in one database transaction, with a post-load check that snapshot totals equal the file to the rupee.
- File is refused if: wrong report, missing columns, Sr. No. gaps, any column total ≠ report total, same file uploaded twice, or the report is older than the latest one loaded.
- Investors are never deleted. Missing from a report → flagged, history kept. The latest import can be undone exactly.
- Investor identity is matched across reports by name + family, and same-name pairs by NJ start date, net investment and AUM (tested).
- PAN, mobile and email are AES-256-GCM encrypted. PAN shows masked; revealing it is audited.
- Passwords bcrypt (12 rounds), lockout after 5 failures, forced change of temporary passwords, sign-out-everywhere, sessions revoked on role/branch/deactivation.
- Validated input everywhere (unknown fields are dropped), parameterised SQL, rate limits, strict security headers.
- New tables live in a separate Postgres schema **`sangam`**. The old tables in `public` (clients, folios, tasks…) are **not touched**.

## Project layout
```
db/migrations/        SQL migrations (applied automatically at start)
src/
  server.js           boot: config → DB → migrations → HTTP → scheduler
  app.js              Express app, security headers, route mounting
  config/env.js       validated environment
  config/business.js  ALL business thresholds (tiers, SLAs, rule limits) — edit here
  db/                 pool + transaction helper, migration runner
  lib/                errors, validation, encryption, dates, audit
  middleware/         auth (JWT + live user check), RBAC + data scoping, error handler
  modules/
    auth/ org/        sign-in, users, branches, NJ code → RM mapping
    imports/          parser (+reconciliation), matcher, diff (events), service (stage/commit/revert)
    investors/        list, 360°, profile, families, access checks
    opportunities/    rules (pure) + engine (sync) + RM workflow
    activities/ tasks/ leads/
    tickets/          service desk + SLA
    metrics/          one engine for "what did each person do between two dates" (targets, contests, performance)
    contests/ performance/ head/   competitions, time-horizon performance, activity feed
    reviews/          quarterly review meetings, questionnaire, coverage, verification
    crosssell/        product gaps per client, CSV export
    targets/ analytics/ notifications/ audit/
  jobs/               scheduler + automation jobs (SLA, escalation, digests, daily engine)
client/               web app — same stack and stylesheet as Saarthi (React 18 + Vite + Chart.js + Tailwind)
  src/index.css       Saarthi's stylesheet, unchanged;  src/sangam.css  Sangam-only components
  src/lib/            api client, auth context, formatters, labels, URL filters
  src/components/     layout (sidebar, header), ui (KPI card, charts, tables, drawers), domain (modals, quick views), settings
  src/pages/          one file per screen
  dist/               production build (created by `npm run build`, served by Express — not committed)
scripts/              migrate, create-admin
test/                 unit + end-to-end tests (real Postgres + real NJ file)
```

## Build and run
```bash
npm install && npm run build     # installs client/ and builds client/dist
npm start                        # API + web app on one port
npm run dev:web                  # (development) Vite on :3000 proxying /api to :4000
```
Railway runs `npm run build` automatically before `npm start` because it is in `package.json` — no extra setting needed.

## Deploy on Railway + Supabase

1. **Supabase** → Project Settings → Database → copy the **Session pooler** connection string (port 5432).
2. **Railway** → service → Variables (see `.env.example`):
   - `DATABASE_URL` = the Supabase string
   - `JWT_SECRET` = output of `openssl rand -hex 32`
   - `FIELD_ENCRYPTION_KEY` = another `openssl rand -hex 32` — **store it in your password manager**; losing it makes saved PAN/mobile/email unreadable
   - Remove the old `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `ADMIN_SECRET`, `ALLOWED_ORIGIN` variables
3. Deploy. On start the app creates the `sangam` schema and tables itself.
4. Create your admin once (Railway → service → ⋯ → Run command, or locally with the same env):
   ```bash
   ADMIN_USERNAME=sanjay ADMIN_NAME="Sanjay" ADMIN_PASSWORD='SomethingLong123' npm run create-admin
   ```
5. Sign in → you'll be asked to set your own password.

## First-day setup (in the app)
1. **Settings → Branches**: add branches (e.g. Vadodara HO, Godhra).
2. **Settings → People**: add the business head (role *Business head*), every RM, branch manager and ops person with a temporary password (they must change it). Set *Reports to* so escalations reach the right manager.
3. **NJ data upload**: upload the Business Insight Report → check the reconciliation → **Commit**.
4. **Settings → People**: RMs found in the NJ report's Partner/Employee column get a login automatically (marked *needs password*). Click 🔑 to issue each a temporary password, and set their branch.
   **NJ name mapping** shows how every NJ name was linked (spelling variants such as "Khandelwal Monika" / "Monika Khandelwal" are merged; firm and branch codes stay as house accounts). Change any line and its clients move instantly.
5. **Service SLAs**: adjust hours per request type if needed.
6. **Review questions / Products**: reword the questionnaire or add products if needed (answers already given are kept).
7. **Targets**: set monthly targets per RM.

## Weekly rhythm (the "auto mode")
- **Ops uploads the NJ report every week** (same day each week). That one upload refreshes every book, detects changes (SIP stopped, redemptions, new investors, RM changes), creates new actions and closes completed ones, and notifies each RM.
- RMs work **Today** and **To-do**, log interactions, raise service requests in the **Service requests**.
- Automation (every 10–60 min): SLA breach → ops manager; 2× SLA → admin; overdue tasks → reminder, then manager after 48 h; resolved tickets auto-close after 72 h; 06:30 IST engine refresh (review cadence, ELSS season); 08:45 IST daily digest to each RM.
- RMs hold quarterly review meetings and log them the same week (meetings older than 45 days can't be logged). In the last month of each quarter, every Monday 09:15 IST, RMs and their managers get a list of clients still not met.
- The head runs the business from **Command centre**: launches contests, checks the activity log, opens any RM's performance.
- Managers review **Team**, **Quarterly reviews** (coverage + verification), **Cross-sell**, **Targets** and **Operations** weekly.

## Tests
```bash
npm test                                   # unit tests
TEST_DATABASE_URL=postgres://…/scratch_db TEST_NJ_FILE=/path/BusinessInsightReport.xls npm test   # + end-to-end
```
The end-to-end test **drops and recreates the `sangam` schema** — point it only at a scratch database, never production.

## Known limits / next steps
- The NJ report has no PAN, mobile, folio or scheme data. RMs capture contact details in the profile; scheme-level analytics need NJ's folio/transaction report (can be added as another importer).
- SheetJS (`xlsx` 0.18.5 from npm) has known advisories for crafted files. Only admin/ops managers can upload. To upgrade: `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`.
- Notifications are in-app. WhatsApp/email delivery can be plugged into `modules/notifications/service.js`.
