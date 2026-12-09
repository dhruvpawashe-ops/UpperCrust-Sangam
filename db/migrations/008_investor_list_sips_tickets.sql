-- Sangam 008: NJ Investor List (the fuller client master), SIP transaction / bounce report, and ticket upgrades.
SET search_path TO sangam, public;

-- ── Investor List: extra per-client fields (null = not reported yet) ─────────────────
ALTER TABLE investors
  ADD COLUMN IF NOT EXISTS ucc              text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS gender           text,
  ADD COLUMN IF NOT EXISTS tax_status       text,
  ADD COLUMN IF NOT EXISTS nj_tags          text,
  ADD COLUMN IF NOT EXISTS age_years        int;

DO $$
DECLARE col text;
BEGIN
  FOREACH col IN ARRAY ARRAY['nj_account_years','xirr_equity','xirr_debt','xirr_other','debt_aum','cash_aum','gold_aum',
    'sip_aum','pms_aum','sip_gross_fy','sip_gross_cy','sip_closed_fy','sip_closed_cy','net_sip_sales_cy','gross_sales_fy',
    'redemptions_fy','net_sales_cy','gross_sales_cy','redemptions_cy','nfo_sales_fy','nfo_sales_cy','direct_equity_nj',
    'direct_equity_other','swp_amount','sip_change_2y','tax_sales_cy','gold_sip','swp_count','live_sip_count','ewa_count']
  LOOP
    EXECUTE format('ALTER TABLE investors ADD COLUMN IF NOT EXISTS %I numeric(18,2)', col);
    EXECUTE format('ALTER TABLE investor_snapshots ADD COLUMN IF NOT EXISTS %I numeric(18,2)', col);
  END LOOP;
END $$;
CREATE INDEX IF NOT EXISTS investors_ucc_idx ON investors USING gin (ucc);

-- ── SIP transaction report (monthly purchase / bounce report) ─────────────────────────
CREATE TABLE IF NOT EXISTS sip_batches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name     text NOT NULL,
  file_hash     text NOT NULL,
  period_from   date,
  period_to     date,
  status        text NOT NULL CHECK (status IN ('validated','committed','discarded','reverted')),
  summary       jsonb NOT NULL DEFAULT '{}',
  staged_rows   jsonb,
  uploaded_by   uuid REFERENCES users(id),
  uploaded_at   timestamptz NOT NULL DEFAULT now(),
  committed_at  timestamptz,
  reverted_at   timestamptz
);

CREATE TABLE IF NOT EXISTS sip_txns (
  id            bigserial PRIMARY KEY,
  batch_id      uuid NOT NULL REFERENCES sip_batches(id),
  nj_trxn_id    text NOT NULL UNIQUE,
  txn_date      date NOT NULL,          -- the SIP date
  exec_date     date,
  trxn_type     text NOT NULL,          -- Purchase(SIP), STP in, Purchase(PIP)…
  is_sip        boolean NOT NULL,
  payment_mode  text,
  investor_name text NOT NULL,
  ucc           text,
  investor_id   uuid REFERENCES investors(id),
  owner_user_id uuid REFERENCES users(id),  -- RM at the time of the report
  scheme        text,
  frequency     text,
  amount        numeric(18,2) NOT NULL,
  bank          text,
  status        text NOT NULL CHECK (status IN ('processed','cancelled')),
  reason        text,
  reason_group  text
);
CREATE INDEX IF NOT EXISTS sip_txns_investor_idx ON sip_txns (investor_id, txn_date);
CREATE INDEX IF NOT EXISTS sip_txns_owner_idx ON sip_txns (owner_user_id, txn_date);
CREATE INDEX IF NOT EXISTS sip_txns_bounce_idx ON sip_txns (txn_date) WHERE status = 'cancelled';

-- SIP bounce follow-ups live with the other actions.
ALTER TABLE opportunities DROP CONSTRAINT IF EXISTS opportunities_source_check;
ALTER TABLE opportunities ADD CONSTRAINT opportunities_source_check CHECK (source IN ('engine','manual','sip_report'));
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS source_ref text;

-- ── Tickets: edit, watchers, rating, attachments ────────────────────────────────────
ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS rating       smallint CHECK (rating BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS rating_note  text,
  ADD COLUMN IF NOT EXISTS edited_at    timestamptz,
  ADD COLUMN IF NOT EXISTS manager_alerted_at timestamptz;

CREATE TABLE IF NOT EXISTS ticket_watchers (
  ticket_id  uuid NOT NULL REFERENCES tickets(id),
  user_id    uuid NOT NULL REFERENCES users(id),
  added_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticket_id, user_id)
);

-- Files are kept in the database (5 MB each, 10 per ticket): no extra storage service to set up.
CREATE TABLE IF NOT EXISTS ticket_attachments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES tickets(id),
  file_name   text NOT NULL,
  mime        text NOT NULL,
  size_bytes  int NOT NULL,
  data        bytea NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE INDEX IF NOT EXISTS ticket_attachments_ticket_idx ON ticket_attachments (ticket_id) WHERE deleted_at IS NULL;

-- A category for SIP problems raised straight from the SIP page.
INSERT INTO ticket_categories (code, name, sla_hours, default_priority, checklist, audience)
SELECT 'sip_issue', 'SIP / mandate problem', 48, 'high', 'Client, scheme, bounce reason, bank mandate status', 'operations'
WHERE NOT EXISTS (SELECT 1 FROM ticket_categories WHERE code = 'sip_issue');
