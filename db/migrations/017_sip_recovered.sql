-- A bounced SIP instalment the client paid soon after (NJ's retry of the debit, or a one-time purchase of the same
-- amount in the same fund) is "recovered": not a bounce any more. recovered_by is the transaction that paid it.
ALTER TABLE sip_txns DROP CONSTRAINT IF EXISTS sip_txns_status_check;
ALTER TABLE sip_txns ADD CONSTRAINT sip_txns_status_check CHECK (status IN ('processed','cancelled','recovered'));
ALTER TABLE sip_txns ADD COLUMN IF NOT EXISTS recovered_by bigint REFERENCES sip_txns(id) ON DELETE SET NULL;
ALTER TABLE sip_txns ADD COLUMN IF NOT EXISTS recovered_at timestamptz;
CREATE INDEX IF NOT EXISTS sip_txns_scheme_idx ON sip_txns (lower(scheme), txn_date);
