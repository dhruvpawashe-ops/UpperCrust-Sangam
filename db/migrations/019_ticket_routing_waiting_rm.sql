-- Operations: each request type can name the ops people who handle it, and a ticket can wait on the RM
-- (documents or an answer from the sales side) with the SLA clock paused, like waiting on the client.
ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_status_check;
ALTER TABLE tickets ADD CONSTRAINT tickets_status_check CHECK (status IN
  ('open','in_progress','pending_client','pending_rm','pending_amc','resolved','closed','cancelled'));

CREATE TABLE IF NOT EXISTS ticket_category_handlers (
  category_id int  NOT NULL REFERENCES ticket_categories(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (category_id, user_id)
);
CREATE INDEX IF NOT EXISTS ticket_category_handlers_user_idx ON ticket_category_handlers (user_id);
