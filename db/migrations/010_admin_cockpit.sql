-- Sangam 010: admin cockpit. A client moved by an admin keeps that RM even when the next NJ report
-- still shows the old Partner/Employee name, until an admin returns the client to the NJ mapping.
SET search_path TO sangam, public;
ALTER TABLE investors
  ADD COLUMN IF NOT EXISTS owner_override    uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS owner_override_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS owner_override_at timestamptz;
CREATE INDEX IF NOT EXISTS investors_owner_override_idx ON investors (owner_override) WHERE owner_override IS NOT NULL;
