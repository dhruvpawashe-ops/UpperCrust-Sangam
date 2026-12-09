-- The first Investor List can arrive with the same date as the Business Insight report already loaded.
-- The list takes over as the master; that day's Business Insight batch is set aside as 'superseded'
-- (kept, and put back if the list is undone).
ALTER TABLE import_batches DROP CONSTRAINT IF EXISTS import_batches_status_check;
ALTER TABLE import_batches ADD CONSTRAINT import_batches_status_check
  CHECK (status IN ('validated','committed','rejected','reverted','discarded','checked','superseded'));
ALTER TABLE import_batches ADD COLUMN IF NOT EXISTS superseded_by uuid REFERENCES import_batches(id);
