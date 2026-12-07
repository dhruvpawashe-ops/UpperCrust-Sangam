-- ════════════════════════════════════════════════════════════
-- Quarterly review meetings + product holdings (cross-sell)
-- ════════════════════════════════════════════════════════════
SET search_path TO sangam, public;

-- Questionnaire is data, so admins can reword / add questions without a deploy.
CREATE TABLE review_questions (
  id          serial PRIMARY KEY,
  code        text NOT NULL UNIQUE,
  prompt      text NOT NULL,
  help        text,
  kind        text NOT NULL CHECK (kind IN ('text','textarea','select','multiselect','rating','yesno','amount','date')),
  options     jsonb NOT NULL DEFAULT '[]',
  required    boolean NOT NULL DEFAULT false,
  sort        int NOT NULL DEFAULT 100,
  is_active   boolean NOT NULL DEFAULT true
);

-- Products we track for every client. Admin-editable.
CREATE TABLE products (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  category    text NOT NULL CHECK (category IN ('protection','investment','fixed_income','retirement','estate','other')),
  sort        int NOT NULL DEFAULT 100,
  is_active   boolean NOT NULL DEFAULT true
);

CREATE TABLE quarterly_reviews (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_id      uuid NOT NULL REFERENCES investors(id),
  household_id     uuid REFERENCES households(id),
  rm_user_id       uuid NOT NULL REFERENCES users(id),   -- who held the meeting
  quarter          text NOT NULL,                         -- e.g. FY27-Q3
  meeting_date     date NOT NULL,
  mode             text NOT NULL CHECK (mode IN ('in_person_office','in_person_client','video','phone')),
  location         text,
  duration_min     int CHECK (duration_min BETWEEN 5 AND 600),
  answers          jsonb NOT NULL DEFAULT '{}',
  satisfaction     smallint CHECK (satisfaction BETWEEN 1 AND 5),
  fresh_investment numeric(18,2),
  next_meeting     date,
  activity_id      uuid REFERENCES activities(id),
  verification     text NOT NULL DEFAULT 'pending' CHECK (verification IN ('pending','verified','flagged')),
  verified_by      uuid REFERENCES users(id),
  verified_at      timestamptz,
  verification_note text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quarterly_reviews_inv_idx ON quarterly_reviews (investor_id, meeting_date DESC);
CREATE INDEX quarterly_reviews_rm_idx  ON quarterly_reviews (rm_user_id, quarter);
CREATE INDEX quarterly_reviews_q_idx   ON quarterly_reviews (quarter, verification);

-- One meeting can cover several family members.
CREATE TABLE review_coverage (
  review_id    uuid NOT NULL REFERENCES quarterly_reviews(id),
  investor_id  uuid NOT NULL REFERENCES investors(id),
  quarter      text NOT NULL,
  meeting_date date NOT NULL,
  PRIMARY KEY (review_id, investor_id)
);
CREATE INDEX review_coverage_q_idx ON review_coverage (quarter, investor_id);

-- What the RM recorded about products at that meeting (history).
CREATE TABLE review_products (
  review_id     uuid NOT NULL REFERENCES quarterly_reviews(id),
  product_code  text NOT NULL REFERENCES products(code),
  holds         boolean NOT NULL,
  interested    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (review_id, product_code)
);

-- Current product picture per client (latest answer wins). Drives cross-sell.
CREATE TABLE investor_products (
  investor_id     uuid NOT NULL REFERENCES investors(id),
  product_code    text NOT NULL REFERENCES products(code),
  holds           boolean NOT NULL,
  interested      boolean NOT NULL DEFAULT false,
  as_of           date NOT NULL,
  source_review   uuid REFERENCES quarterly_reviews(id),
  updated_by      uuid REFERENCES users(id),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (investor_id, product_code)
);
CREATE INDEX investor_products_prod_idx ON investor_products (product_code, holds, interested);

INSERT INTO products (code, name, category, sort) VALUES
 ('life_insurance',   'Life insurance (term)',         'protection',   10),
 ('health_insurance', 'Health / medical insurance',    'protection',   20),
 ('accident_cover',   'Personal accident / critical illness', 'protection', 30),
 ('pms',              'PMS',                           'investment',   40),
 ('aif',              'AIF',                           'investment',   50),
 ('direct_equity',    'Direct equity / demat',         'investment',   60),
 ('fixed_deposit',    'Fixed deposit (corporate / bank)', 'fixed_income', 70),
 ('bonds',            'Bonds / NCDs',                  'fixed_income', 80),
 ('gold',             'Gold (SGB / ETF)',              'investment',   90),
 ('nps',              'NPS',                           'retirement',  100),
 ('will',             'Will / estate planning',        'estate',      110),
 ('loan_against_mf',  'Loan against securities',       'other',       120);

INSERT INTO review_questions (code, prompt, help, kind, options, required, sort) VALUES
 ('discussion',   'What was discussed in the meeting?', 'Portfolio performance, goals, concerns — in your own words. The next RM will read this.', 'textarea', '[]', true, 10),
 ('life_events',  'Any change in the client''s life or finances?', NULL, 'multiselect',
   '["None","New job / promotion","Business change","Marriage","Child born","Child education","Retirement","Property purchase","Inheritance / windfall","Health issue","Relocation"]', true, 20),
 ('goals_12m',    'Money needed in the next 12 months, and for what?', 'e.g. ₹15 L for daughter''s admission in June', 'textarea', '[]', false, 30),
 ('risk_check',   'Is the risk profile still right?', NULL, 'select',
   '["Unchanged","Wants lower risk","Can take higher risk","Needs fresh risk profiling"]', true, 40),
 ('satisfaction', 'How satisfied is the client with us?', '1 = unhappy, 5 = delighted', 'rating', '[]', true, 50),
 ('fresh_money',  'Fresh investment expected (₹)', 'Amount the client indicated they will invest in the next 3 months', 'amount', '[]', false, 60),
 ('concerns',     'Any complaint or service issue raised?', 'If yes, raise a service request so operations can fix it', 'textarea', '[]', false, 70),
 ('referrals',    'Referrals given (names / numbers)', NULL, 'textarea', '[]', false, 80),
 ('next_steps',   'Agreed next steps', NULL, 'textarea', '[]', true, 90);
