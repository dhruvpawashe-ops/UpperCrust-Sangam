-- Ops to-do, more advanced: a task can be broken into steps, repeat (daily, weekly, monthly), and be tied to a ticket.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS repeat     text CHECK (repeat IN ('daily','weekly','monthly'));
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS repeat_of  uuid REFERENCES tasks(id) ON DELETE SET NULL;  -- the occurrence this one came from
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS ticket_id  uuid REFERENCES tickets(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tasks_repeat_next_idx ON tasks (repeat_of) WHERE repeat_of IS NOT NULL;
CREATE INDEX IF NOT EXISTS tasks_ticket_idx ON tasks (ticket_id) WHERE ticket_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS task_steps (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id    uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title      text NOT NULL,
  position   int  NOT NULL DEFAULT 0,
  done_at    timestamptz,
  done_by    uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_steps_task_idx ON task_steps (task_id, position);
