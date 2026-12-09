-- Sangam 011: RM review meetings — a leader sits down with one RM, looks at all their numbers together,
-- writes what was discussed and agrees actions (which become tasks for the RM).
SET search_path TO sangam, public;

CREATE TABLE IF NOT EXISTS rm_meetings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rm_id         uuid NOT NULL REFERENCES users(id),
  held_by       uuid NOT NULL REFERENCES users(id),
  held_on       date NOT NULL,
  period_from   date NOT NULL,
  period_to     date NOT NULL,
  rating        smallint CHECK (rating BETWEEN 1 AND 5),
  strengths     text,
  concerns      text,
  notes         text,
  next_meeting  date,
  snapshot      jsonb NOT NULL DEFAULT '{}',   -- key numbers on the day, to compare at the next meeting
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX IF NOT EXISTS rm_meetings_rm_idx ON rm_meetings (rm_id, held_on DESC) WHERE deleted_at IS NULL;

-- Actions agreed in a meeting are ordinary tasks for the RM, linked back to the meeting.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS meeting_id uuid REFERENCES rm_meetings(id);
CREATE INDEX IF NOT EXISTS tasks_meeting_idx ON tasks (meeting_id) WHERE meeting_id IS NOT NULL;
