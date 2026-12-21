-- Two more request types for operations, and files sent inside the ticket chat.
INSERT INTO ticket_categories (code, name, default_priority, sla_hours, checklist, audience) VALUES
  ('account_opening', 'Account opening', 'medium', 72, 'PAN, Aadhaar, photo, cancelled cheque, nominee details, FATCA', 'operations'),
  ('account_mapping', 'Account mapping', 'medium', 48, 'Client name, PAN, current RM or ARN, who it should be mapped to', 'operations')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE ticket_comments ADD COLUMN IF NOT EXISTS attachment_id uuid REFERENCES ticket_attachments(id);
