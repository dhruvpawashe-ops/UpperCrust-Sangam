-- ════════════════════════════════════════════════════════════
-- Sangam v3 — core schema
-- Everything lives in schema "sangam" so legacy tables in "public"
-- (clients, folios, tasks, leads ...) are never touched.
-- ════════════════════════════════════════════════════════════
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS sangam;
SET search_path TO sangam, public;

-- ── Org ─────────────────────────────────────────────────────
CREATE TABLE branches (
  id          serial PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  city        text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username              text NOT NULL,
  full_name             text NOT NULL,
  email                 text,
  phone                 text,
  role                  text NOT NULL CHECK (role IN
                        ('admin','management','branch_manager','rm','ops_manager','ops_executive')),
  branch_id             int REFERENCES branches(id),
  manager_id            uuid REFERENCES users(id),
  arn                   text,
  euin                  text,
  is_active             boolean NOT NULL DEFAULT true,
  must_change_password  boolean NOT NULL DEFAULT true,
  password_hash         text NOT NULL,
  token_version         int NOT NULL DEFAULT 0,
  failed_logins         int NOT NULL DEFAULT 0,
  locked_until          timestamptz,
  last_login_at         timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_uq ON users (lower(username));

-- NJ "Partner/Employee" codes → user. Several codes may map to one user.
CREATE TABLE rm_codes (
  code          text PRIMARY KEY,          -- normalised (lower, single spaces)
  display_code  text NOT NULL,             -- as it appears in the NJ file
  user_id       uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ── Imports & snapshots ─────────────────────────────────────
CREATE TABLE import_batches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source        text NOT NULL DEFAULT 'nj_business_insight',
  file_name     text NOT NULL,
  file_hash     text NOT NULL,
  as_on_date    date NOT NULL,
  fy            text,
  status        text NOT NULL CHECK (status IN ('validated','committed','rejected','reverted','discarded')),
  row_count     int NOT NULL DEFAULT 0,
  summary       jsonb NOT NULL DEFAULT '{}',
  warnings      jsonb NOT NULL DEFAULT '[]',
  errors        jsonb NOT NULL DEFAULT '[]',
  staged_rows   jsonb,                      -- cleared after commit/discard
  uploaded_by   uuid REFERENCES users(id),
  uploaded_at   timestamptz NOT NULL DEFAULT now(),
  committed_by  uuid REFERENCES users(id),
  committed_at  timestamptz,
  reverted_by   uuid REFERENCES users(id),
  reverted_at   timestamptz
);
CREATE INDEX import_batches_status_idx ON import_batches (status, as_on_date DESC);
-- Only one committed batch per as-on date
CREATE UNIQUE INDEX import_batches_committed_date_uq ON import_batches (as_on_date) WHERE status = 'committed';

CREATE TABLE households (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hkey        text NOT NULL UNIQUE,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE investors (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base_key          text NOT NULL,        -- name|group (normalised)
  ident_key         text NOT NULL UNIQUE, -- base_key or base_key#n when names collide
  name              text NOT NULL,
  household_id      uuid REFERENCES households(id),
  rm_code           text,
  owner_user_id     uuid REFERENCES users(id),
  branch_id         int REFERENCES branches(id),
  nj_start_date     date,
  first_seen_batch  uuid REFERENCES import_batches(id),
  last_seen_batch   uuid REFERENCES import_batches(id),
  in_latest_feed    boolean NOT NULL DEFAULT true,
  tier              text,
  -- current metrics (copy of latest snapshot)
  nj_age_years      numeric(8,2),
  net_sales_fy      numeric(18,2) NOT NULL DEFAULT 0,
  net_sip_sales_fy  numeric(18,2) NOT NULL DEFAULT 0,
  live_sip_fy       numeric(18,2) NOT NULL DEFAULT 0,
  tax_sales_fy      numeric(18,2) NOT NULL DEFAULT 0,
  active_ewa        int NOT NULL DEFAULT 0,
  net_investment    numeric(18,2) NOT NULL DEFAULT 0,
  live_sip          numeric(18,2) NOT NULL DEFAULT 0,
  topup_sip         numeric(18,2) NOT NULL DEFAULT 0,
  latest_sip_date   date,
  elss_sip          numeric(18,2) NOT NULL DEFAULT 0,
  equity_aum        numeric(18,2) NOT NULL DEFAULT 0,
  mf_aum            numeric(18,2) NOT NULL DEFAULT 0,
  equity_pct        numeric(7,2)  NOT NULL DEFAULT 0,
  total_investment  numeric(18,2) NOT NULL DEFAULT 0,
  total_aum         numeric(18,2) NOT NULL DEFAULT 0,
  xirr              numeric(9,2),
  xirr_as_on        date,
  needs_with_gap    int NOT NULL DEFAULT 0,
  sip_gap           numeric(18,2) NOT NULL DEFAULT 0,
  lumpsum_gap       numeric(18,2) NOT NULL DEFAULT 0,
  -- CRM-owned profile (never overwritten by imports)
  mobile_enc        text,
  email_enc         text,
  pan_enc           text,
  pan_last4         text,
  dob               date,
  anniversary       date,
  city              text,
  occupation        text,
  risk_profile      text CHECK (risk_profile IN ('conservative','moderate','balanced','growth','aggressive')),
  kyc_status        text CHECK (kyc_status IN ('verified','registered','on_hold','rejected','unknown')),
  nominee_status    text CHECK (nominee_status IN ('registered','opted_out','pending','unknown')),
  preferred_channel text CHECK (preferred_channel IN ('call','whatsapp','email','meeting')),
  profile_notes     text,
  tags              text[] NOT NULL DEFAULT '{}',
  last_contacted_at timestamptz,
  last_review_at    timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX investors_owner_idx     ON investors (owner_user_id);
CREATE INDEX investors_branch_idx    ON investors (branch_id);
CREATE INDEX investors_household_idx ON investors (household_id);
CREATE INDEX investors_base_key_idx  ON investors (base_key);
CREATE INDEX investors_name_idx ON investors (lower(name));
CREATE INDEX investors_aum_idx       ON investors (total_aum DESC);

CREATE TABLE investor_snapshots (
  batch_id          uuid NOT NULL REFERENCES import_batches(id),
  investor_id       uuid NOT NULL REFERENCES investors(id),
  as_on_date        date NOT NULL,
  rm_code           text,
  owner_user_id     uuid REFERENCES users(id),
  nj_age_years      numeric(8,2),
  net_sales_fy      numeric(18,2) NOT NULL DEFAULT 0,
  net_sip_sales_fy  numeric(18,2) NOT NULL DEFAULT 0,
  live_sip_fy       numeric(18,2) NOT NULL DEFAULT 0,
  tax_sales_fy      numeric(18,2) NOT NULL DEFAULT 0,
  active_ewa        int NOT NULL DEFAULT 0,
  net_investment    numeric(18,2) NOT NULL DEFAULT 0,
  live_sip          numeric(18,2) NOT NULL DEFAULT 0,
  topup_sip         numeric(18,2) NOT NULL DEFAULT 0,
  latest_sip_date   date,
  elss_sip          numeric(18,2) NOT NULL DEFAULT 0,
  equity_aum        numeric(18,2) NOT NULL DEFAULT 0,
  mf_aum            numeric(18,2) NOT NULL DEFAULT 0,
  equity_pct        numeric(7,2)  NOT NULL DEFAULT 0,
  total_investment  numeric(18,2) NOT NULL DEFAULT 0,
  total_aum         numeric(18,2) NOT NULL DEFAULT 0,
  xirr              numeric(9,2),
  xirr_as_on        date,
  needs_with_gap    int NOT NULL DEFAULT 0,
  sip_gap           numeric(18,2) NOT NULL DEFAULT 0,
  lumpsum_gap       numeric(18,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (batch_id, investor_id)
);
CREATE INDEX investor_snapshots_inv_idx ON investor_snapshots (investor_id, as_on_date DESC);
CREATE INDEX investor_snapshots_date_idx ON investor_snapshots (as_on_date);

-- Change feed derived by comparing consecutive snapshots
CREATE TABLE investor_events (
  id           bigserial PRIMARY KEY,
  investor_id  uuid NOT NULL REFERENCES investors(id),
  batch_id     uuid NOT NULL REFERENCES import_batches(id),
  event_type   text NOT NULL,
  old_value    text,
  new_value    text,
  amount       numeric(18,2),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX investor_events_inv_idx   ON investor_events (investor_id, created_at DESC);
CREATE INDEX investor_events_batch_idx ON investor_events (batch_id);

-- ── Sales engine ────────────────────────────────────────────
CREATE TABLE opportunities (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_id     uuid REFERENCES investors(id),
  type            text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('sales','service','alert')),
  title           text NOT NULL,
  detail          text,
  potential_value numeric(18,2),
  priority        smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  status          text NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','in_progress','converted','lost','expired','dismissed')),
  owner_user_id   uuid REFERENCES users(id),
  source          text NOT NULL DEFAULT 'engine' CHECK (source IN ('engine','manual')),
  generated_batch uuid REFERENCES import_batches(id),
  first_action_at timestamptz,
  due_date        date,
  closed_at       timestamptz,
  closed_reason   text,
  closed_by       uuid REFERENCES users(id),
  closed_batch    uuid REFERENCES import_batches(id),
  system_closed   boolean NOT NULL DEFAULT false,
  persistent      boolean NOT NULL DEFAULT false,  -- event alerts: not auto-closed by data
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX opportunities_open_uq ON opportunities (investor_id, type)
  WHERE status IN ('open','in_progress');
CREATE INDEX opportunities_owner_idx ON opportunities (owner_user_id, status);

CREATE TABLE leads (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  text NOT NULL,
  phone_enc             text,
  email_enc             text,
  city                  text,
  source                text NOT NULL,
  stage                 text NOT NULL DEFAULT 'new'
                        CHECK (stage IN ('new','contacted','meeting','proposal','won','lost')),
  expected_amount       numeric(18,2),
  product_interest      text[] NOT NULL DEFAULT '{}',
  owner_user_id         uuid NOT NULL REFERENCES users(id),
  branch_id             int REFERENCES branches(id),
  next_followup_at      timestamptz,
  lost_reason           text,
  converted_investor_id uuid REFERENCES investors(id),
  notes                 text,
  stage_changed_at      timestamptz NOT NULL DEFAULT now(),
  created_by            uuid REFERENCES users(id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX leads_owner_idx ON leads (owner_user_id, stage);

CREATE TABLE activities (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type             text NOT NULL CHECK (type IN ('call','meeting','whatsapp','email','review','note')),
  investor_id      uuid REFERENCES investors(id),
  lead_id          uuid REFERENCES leads(id),
  opportunity_id   uuid REFERENCES opportunities(id),
  subject          text NOT NULL,
  notes            text,
  outcome          text CHECK (outcome IN ('connected','not_reachable','interested','not_interested',
                                           'follow_up','committed','completed')),
  amount_committed numeric(18,2),
  occurred_at      timestamptz NOT NULL DEFAULT now(),
  created_by       uuid NOT NULL REFERENCES users(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_investor_idx ON activities (investor_id, occurred_at DESC);
CREATE INDEX activities_user_idx     ON activities (created_by, occurred_at DESC);

CREATE TABLE tasks (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title           text NOT NULL,
  description     text,
  priority        text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done','cancelled')),
  due_at          timestamptz NOT NULL,
  assigned_to     uuid NOT NULL REFERENCES users(id),
  created_by      uuid REFERENCES users(id),   -- null = system
  investor_id     uuid REFERENCES investors(id),
  lead_id         uuid REFERENCES leads(id),
  opportunity_id  uuid REFERENCES opportunities(id),
  completed_at    timestamptz,
  escalated_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_assignee_idx ON tasks (assigned_to, status, due_at);

CREATE TABLE targets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id),
  period_start  date NOT NULL,               -- first day of month
  metric        text NOT NULL,
  target_value  numeric(18,2) NOT NULL CHECK (target_value >= 0),
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, period_start, metric)
);

-- ── Operations / ticketing ──────────────────────────────────
CREATE TABLE ticket_categories (
  id                serial PRIMARY KEY,
  code              text NOT NULL UNIQUE,
  name              text NOT NULL,
  default_priority  text NOT NULL DEFAULT 'medium' CHECK (default_priority IN ('low','medium','high','critical')),
  sla_hours         int NOT NULL CHECK (sla_hours > 0),
  checklist         text,
  is_active         boolean NOT NULL DEFAULT true
);

CREATE SEQUENCE ticket_number_seq START 1001;

CREATE TABLE tickets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number              text NOT NULL UNIQUE,
  category_id         int NOT NULL REFERENCES ticket_categories(id),
  subject             text NOT NULL,
  description         text,
  priority            text NOT NULL CHECK (priority IN ('low','medium','high','critical')),
  status              text NOT NULL DEFAULT 'open' CHECK (status IN
                      ('open','in_progress','pending_client','pending_amc','resolved','closed','cancelled')),
  investor_id         uuid REFERENCES investors(id),
  rm_user_id          uuid REFERENCES users(id),   -- client's RM (accountable on sales side)
  raised_by           uuid NOT NULL REFERENCES users(id),
  assigned_to         uuid REFERENCES users(id),
  amount              numeric(18,2),
  amc                 text,
  folio               text,
  scheme              text,
  due_at              timestamptz NOT NULL,
  first_response_at   timestamptz,
  resolved_at         timestamptz,
  closed_at           timestamptz,
  sla_paused_at       timestamptz,
  sla_paused_minutes  int NOT NULL DEFAULT 0,
  sla_breached        boolean NOT NULL DEFAULT false,
  escalation_level    smallint NOT NULL DEFAULT 0,
  resolution_note     text,
  reopen_count        int NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tickets_status_idx   ON tickets (status, due_at);
CREATE INDEX tickets_assignee_idx ON tickets (assigned_to, status);
CREATE INDEX tickets_rm_idx       ON tickets (rm_user_id, status);
CREATE INDEX tickets_investor_idx ON tickets (investor_id);

CREATE TABLE ticket_comments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES tickets(id),
  author_id   uuid NOT NULL REFERENCES users(id),
  body        text NOT NULL,
  is_internal boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_comments_ticket_idx ON ticket_comments (ticket_id, created_at);

CREATE TABLE ticket_events (
  id          bigserial PRIMARY KEY,
  ticket_id   uuid NOT NULL REFERENCES tickets(id),
  actor_id    uuid REFERENCES users(id),   -- null = system
  event       text NOT NULL,
  from_status text,
  to_status   text,
  meta        jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_events_ticket_idx ON ticket_events (ticket_id, created_at);

-- ── Platform ────────────────────────────────────────────────
CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id),
  type        text NOT NULL,
  title       text NOT NULL,
  body        text,
  link        text,
  is_read     boolean NOT NULL DEFAULT false,
  dedupe_key  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, is_read, created_at DESC);
CREATE UNIQUE INDEX notifications_dedupe_uq ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users(id),
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  ip          text,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_entity_idx ON audit_log (entity, entity_id, at DESC);
CREATE INDEX audit_log_actor_idx  ON audit_log (actor_id, at DESC);

CREATE TABLE job_runs (
  name         text PRIMARY KEY,
  last_run_at  timestamptz NOT NULL,
  last_result  jsonb
);

-- ── Seed: ticket categories with SLAs (editable later) ─────
INSERT INTO ticket_categories (code, name, default_priority, sla_hours, checklist) VALUES
 ('purchase',        'Lumpsum purchase',                'high',     24, 'Cheque/NEFT proof, scheme, folio'),
 ('sip_register',    'New SIP registration',            'medium',   48, 'Mandate status, SIP date, amount'),
 ('sip_modify',      'SIP top-up / modify / pause',     'medium',   48, 'Folio, current SIP, change requested'),
 ('sip_cancel',      'SIP cancellation',                'high',     24, 'Reason captured, retention call done by RM'),
 ('redemption',      'Redemption',                      'high',     24, 'Amount/units, bank account, reason captured'),
 ('switch_stp',      'Switch / STP / SWP',              'medium',   48, 'From/to scheme, amount'),
 ('kyc',             'KYC / re-KYC / modification',     'medium',   72, 'PAN, Aadhaar, address proof'),
 ('nominee',         'Nominee registration / change',   'medium',   72, 'Nominee details, share %'),
 ('bank_mandate',    'Bank change / mandate (NACH)',    'medium',   72, 'Cancelled cheque, mandate form'),
 ('contact_update',  'Mobile / email / address update', 'low',      72, 'Self-attested proof'),
 ('transmission',    'Transmission (death claim)',      'high',    240, 'Death certificate, claimant KYC, NOC'),
 ('statement',       'Statement / capital gains report','low',      24, 'Period, format'),
 ('nfo',             'NFO application',                 'high',     24, 'NFO close date, amount'),
 ('complaint',       'Client complaint',                'critical', 24, 'Root cause, RM informed, response sent'),
 ('other',           'Other service request',           'medium',   72, NULL);
