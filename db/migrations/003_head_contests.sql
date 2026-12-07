-- ════════════════════════════════════════════════════════════
-- Business head role + sales competitions
-- ════════════════════════════════════════════════════════════
SET search_path TO sangam, public;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN
  ('admin','head','management','branch_manager','rm','ops_manager','ops_executive'));

CREATE TABLE contests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text NOT NULL,
  description   text,
  metric        text NOT NULL,
  start_date    date NOT NULL,
  end_date      date NOT NULL CHECK (end_date >= start_date),
  target_value  numeric(18,2) CHECK (target_value IS NULL OR target_value > 0),
  prize         text,
  status        text NOT NULL DEFAULT 'live' CHECK (status IN ('live','completed','cancelled')),
  results       jsonb,               -- frozen leaderboard when completed
  created_by    uuid NOT NULL REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  cancel_reason text
);
CREATE INDEX contests_status_idx ON contests (status, end_date);

CREATE TABLE contest_participants (
  contest_id  uuid NOT NULL REFERENCES contests(id),
  user_id     uuid NOT NULL REFERENCES users(id),
  PRIMARY KEY (contest_id, user_id)
);
CREATE INDEX contest_participants_user_idx ON contest_participants (user_id);
