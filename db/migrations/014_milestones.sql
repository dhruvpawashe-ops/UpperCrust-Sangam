-- Automatic milestone posts on the team feed. Sangam itself is the author (author_id NULL) and the person
-- being celebrated is the subject. Each milestone is recorded once in milestones_hit, so it is never posted twice;
-- undoing the upload that caused it removes both the record and the post.
ALTER TABLE feed_posts ALTER COLUMN author_id DROP NOT NULL;
ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES users(id);
ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS milestone  text;   -- rule code, e.g. rm_aum
ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS source_ref text;   -- nj:<batch> · sip:<batch> · daily · contest:<id>
CREATE INDEX IF NOT EXISTS feed_posts_source_idx ON feed_posts (source_ref) WHERE source_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS milestones_hit (
  key        text PRIMARY KEY,            -- e.g. rm_aum:<user>:250000000
  rule       text NOT NULL,
  user_id    uuid REFERENCES users(id),
  post_id    uuid REFERENCES feed_posts(id),
  source_ref text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS milestones_hit_source_idx ON milestones_hit (source_ref);

-- Admin changes to the built-in rules (on/off and the amounts). Missing rows use the defaults in code.
CREATE TABLE IF NOT EXISTS milestone_settings (
  rule       text PRIMARY KEY,
  enabled    boolean NOT NULL,
  steps      numeric[],
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Birthdays and work anniversaries.
ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date date;
ALTER TABLE users ADD COLUMN IF NOT EXISTS joined_on  date;
