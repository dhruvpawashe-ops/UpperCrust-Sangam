-- Sangam 006: everything a client holds outside the NJ mutual fund feed (FDs, PMS, insurance, bonds…),
-- entered by the RM, so a client's whole wealth lives in one place and on the one-page wealth card.
SET search_path TO sangam, public;

INSERT INTO products (code, name, category, sort) VALUES
  ('life_savings',    'Life insurance (savings / ULIP)', 'protection',   15),
  ('general_insurance','Motor / home / other insurance', 'protection',   35),
  ('small_savings',   'PPF / post office / small savings', 'fixed_income', 85),
  ('real_estate',     'Real estate',                     'other',        125),
  ('other_investment','Other investment',                'other',        130)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS holdings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_id     uuid NOT NULL REFERENCES investors(id),
  product_code    text NOT NULL REFERENCES products(code),
  provider        text,                    -- bank, insurer, AMC, PMS house
  plan            text,                    -- scheme, policy or FD name
  reference_enc   text,                    -- policy / FD / folio number, encrypted
  reference_last4 text,
  invested        numeric(16,2),           -- principal or amount invested
  current_value   numeric(16,2),           -- latest value (not for pure cover)
  value_as_of     date,
  sum_assured     numeric(16,2),           -- insurance cover
  premium         numeric(16,2),
  premium_freq    text CHECK (premium_freq IN ('monthly','quarterly','half_yearly','yearly','single')),
  rate            numeric(6,2),            -- interest / coupon %
  start_date      date,
  maturity_date   date,                    -- FD / bond maturity, policy end
  renewal_date    date,                    -- next premium or renewal
  through_us      boolean NOT NULL DEFAULT true,  -- placed by UpperCrust, or held elsewhere
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active','matured','closed')),
  notes           text,
  created_by      uuid REFERENCES users(id),
  updated_by      uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
CREATE INDEX IF NOT EXISTS holdings_investor_idx ON holdings (investor_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS holdings_due_idx ON holdings (maturity_date, renewal_date) WHERE deleted_at IS NULL AND status = 'active';
