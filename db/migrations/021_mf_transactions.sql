-- NJ "Processed Transaction Detail Report": every processed purchase, SIP, STP, switch, redemption and SWP.
-- Loaded month by month (both the purchase side and the redemption side of the report); a row seen in an earlier
-- file is not stored twice. Feeds the Transactions page (STP, SWP, redemptions, switches).
CREATE TABLE IF NOT EXISTS mf_txn_batches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name     text NOT NULL,
  file_hash     text NOT NULL,
  side          text,                      -- 'purchase', 'redemption' or 'both', from the types in the file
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

CREATE TABLE IF NOT EXISTS mf_txns (
  id            bigserial PRIMARY KEY,
  batch_id      uuid NOT NULL REFERENCES mf_txn_batches(id) ON DELETE CASCADE,
  row_key       text NOT NULL UNIQUE,      -- the same transaction in two files has the same key
  txn_date      date NOT NULL,
  post_date     date,
  kind          text NOT NULL,             -- sip, lumpsum, nfo, stp_in, stp_out, switch_in, switch_out, redemption, swp, ...
  direction     text NOT NULL CHECK (direction IN ('in','out')),
  trxn_type     text NOT NULL,             -- as NJ writes it, e.g. "SWI (STP)"
  trxn_mode     text,
  partner       text,                      -- NJ Partner/Employee (the RM code)
  group_name    text,
  investor_name text NOT NULL,
  investor_id   uuid REFERENCES investors(id),
  owner_user_id uuid REFERENCES users(id),
  folio         text,
  scheme        text,
  isin          text,
  nav           numeric(18,6),
  units         numeric(20,4),
  amount        numeric(18,2) NOT NULL,
  exit_load     numeric(18,2),
  tds           numeric(18,2)
);
CREATE INDEX IF NOT EXISTS mf_txns_kind_date_idx ON mf_txns (kind, txn_date);
CREATE INDEX IF NOT EXISTS mf_txns_investor_idx ON mf_txns (investor_id, txn_date);
CREATE INDEX IF NOT EXISTS mf_txns_owner_idx ON mf_txns (owner_user_id, txn_date);
CREATE INDEX IF NOT EXISTS mf_txns_batch_idx ON mf_txns (batch_id);
