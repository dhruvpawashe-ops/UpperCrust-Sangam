-- Sangam 007: write long rupee figures in action titles the short way (₹8,55,65,761 → ₹8.56 Cr),
-- matching how new actions are now worded.
SET search_path TO sangam, public;

CREATE OR REPLACE FUNCTION pg_temp.short_rupees(t text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE m text[]; n numeric; rep text;
BEGIN
  IF t IS NULL THEN RETURN t; END IF;
  LOOP
    m := regexp_match(t, '₹([0-9]{1,3}(,[0-9]{2})*,[0-9]{3})(?![0-9])');
    EXIT WHEN m IS NULL;
    n := replace(m[1], ',', '')::numeric;
    rep := CASE WHEN n >= 1e7 THEN '₹' || to_char(n / 1e7, 'FM999990.00') || ' Cr'
                WHEN n >= 1e5 THEN '₹' || to_char(n / 1e5, 'FM990.00') || ' L'
                ELSE '₹#' || m[1] END;
    t := regexp_replace(t, '₹' || m[1] || '(?![0-9])', rep);
  END LOOP;
  RETURN replace(t, '₹#', '₹');
END $$;

UPDATE opportunities
   SET title = pg_temp.short_rupees(title), detail = pg_temp.short_rupees(detail)
 WHERE title ~ '₹[0-9,]{7,}' OR detail ~ '₹[0-9,]{7,}';
