-- Ops to-do: work often arrives by word of mouth. Record who gave it and when, how far along it is,
-- what it is waiting on, and a running log of updates.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS given_by      uuid REFERENCES users(id);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS given_by_name text;   -- someone not in Sangam (a client, an AMC)
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS given_on      date;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS progress      smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS waiting_on    text;   -- set while blocked on someone else

CREATE TABLE IF NOT EXISTS task_updates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id),
  note        text,
  status      text,       -- status after this update, when it changed
  progress    smallint,   -- progress after this update, when it changed
  waiting_on  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_updates_task_idx ON task_updates (task_id, created_at);
CREATE INDEX IF NOT EXISTS tasks_given_by_idx ON tasks (given_by) WHERE given_by IS NOT NULL;
