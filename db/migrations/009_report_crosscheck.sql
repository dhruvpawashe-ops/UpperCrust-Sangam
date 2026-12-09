-- Sangam 009: a Business Insight report uploaded after the Investor List is a cross-check, not a load.
-- It is kept with status 'checked' so the comparison can be read again later.
SET search_path TO sangam, public;
ALTER TABLE import_batches DROP CONSTRAINT IF EXISTS import_batches_status_check;
ALTER TABLE import_batches ADD CONSTRAINT import_batches_status_check
  CHECK (status IN ('validated','committed','rejected','reverted','discarded','checked'));
