-- Sangam 005: retire goal-gap call suggestions; open ticketing to everyone (not just operations).
SET search_path TO sangam, public;

UPDATE opportunities
   SET status = 'expired', closed_at = now(), system_closed = true, closed_reason = 'Goal-gap suggestions retired'
 WHERE type IN ('NEED_GAP_LUMPSUM', 'NEED_GAP_SIP') AND status IN ('open', 'in_progress');

-- 'operations': goes to the ops team (auto-assigned). 'anyone': the requester picks the person.
ALTER TABLE ticket_categories ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'operations';
ALTER TABLE ticket_categories DROP CONSTRAINT IF EXISTS ticket_categories_audience_check;
ALTER TABLE ticket_categories ADD CONSTRAINT ticket_categories_audience_check CHECK (audience IN ('operations', 'anyone'));

INSERT INTO ticket_categories (code, name, default_priority, sla_hours, checklist, audience) VALUES
  ('general',        'General request',                 'medium', 48, NULL, 'anyone'),
  ('approval',       'Approval needed',                 'high',   24, NULL, 'anyone'),
  ('client_help',    'Help with a client',              'medium', 24, NULL, 'anyone'),
  ('data_fix',       'Data / report correction',        'medium', 48, NULL, 'anyone'),
  ('it_access',      'IT, login or access',             'medium', 24, NULL, 'anyone'),
  ('info_request',   'Information or document request', 'low',    72, NULL, 'anyone')
ON CONFLICT (code) DO UPDATE SET audience = EXCLUDED.audience;
