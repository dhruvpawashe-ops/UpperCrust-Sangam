-- RM linking happens automatically from NJ "Partner/Employee" names.
SET search_path TO sangam, public;
ALTER TABLE users    ADD COLUMN IF NOT EXISTS auto_created boolean NOT NULL DEFAULT false;
ALTER TABLE rm_codes ADD COLUMN IF NOT EXISTS is_house boolean NOT NULL DEFAULT false;
ALTER TABLE rm_codes ADD COLUMN IF NOT EXISTS auto_linked boolean NOT NULL DEFAULT false;
