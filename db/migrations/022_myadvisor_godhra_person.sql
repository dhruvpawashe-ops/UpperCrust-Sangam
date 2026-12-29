-- "MyAdvisor Godhra Branch" in NJ is one of our team members, not a house account. Unflag it so the start-up
-- auto-link gives it a person (MyAdvisor Godhra, Godhra branch) and moves its clients to them.
UPDATE rm_codes SET is_house = false, auto_linked = false, updated_at = now()
 WHERE is_house AND user_id IS NULL AND lower(display_code) ~ 'myadvisor' AND lower(display_code) ~ 'godhra';
