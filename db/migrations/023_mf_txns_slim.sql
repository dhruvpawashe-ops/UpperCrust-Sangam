-- Keep two years of transactions small enough for a small database: drop columns nothing reads (the NJ code and
-- family name are used only to match the client while loading; ISIN, mode and post date are not shown), store the
-- duplicate check as 20 bytes instead of 40 characters (this also rewrites the table, giving back wasted space),
-- and index what telling STP from switch needs.
ALTER TABLE mf_txns DROP COLUMN IF EXISTS partner, DROP COLUMN IF EXISTS group_name, DROP COLUMN IF EXISTS isin,
  DROP COLUMN IF EXISTS trxn_mode, DROP COLUMN IF EXISTS post_date;
ALTER TABLE mf_txns ALTER COLUMN row_key TYPE bytea USING decode(row_key, 'hex');
DROP INDEX IF EXISTS mf_txns_batch_idx;
CREATE INDEX IF NOT EXISTS mf_txns_batch_idx ON mf_txns USING brin (batch_id);
CREATE INDEX IF NOT EXISTS mf_txns_stp_in_idx ON mf_txns (lower(investor_name), txn_date) WHERE kind = 'stp_in';
-- Rows whose kind is worked out after loading (NJ's plain RED and SWO).
CREATE INDEX IF NOT EXISTS mf_txns_type_idx ON mf_txns (upper(trxn_type)) WHERE upper(trxn_type) IN ('RED', 'SWO');
