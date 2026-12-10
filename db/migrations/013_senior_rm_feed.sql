-- Senior relationship manager role (own book, plus the performance of RMs who report to them)
-- and the team feed: posts, wins, events with RSVPs, client meetings others can join.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN
  ('admin','head','management','branch_manager','senior_rm','rm','ops_manager','ops_executive'));

CREATE TABLE IF NOT EXISTS feed_posts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id   uuid NOT NULL REFERENCES users(id),
  kind        text NOT NULL CHECK (kind IN ('post','win','event','client_meeting')),
  body        text,
  title       text,
  starts_at   timestamptz,
  place       text,
  client_name text,
  pinned      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CHECK (kind NOT IN ('event','client_meeting') OR starts_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS feed_posts_recent_idx ON feed_posts (created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS feed_posts_upcoming_idx ON feed_posts (starts_at) WHERE deleted_at IS NULL AND starts_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS feed_reactions (
  post_id    uuid NOT NULL REFERENCES feed_posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id),
  reaction   text NOT NULL CHECK (reaction IN ('like','clap','celebrate','heart')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id, reaction)
);

CREATE TABLE IF NOT EXISTS feed_rsvps (
  post_id    uuid NOT NULL REFERENCES feed_posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id),
  answer     text NOT NULL CHECK (answer IN ('going','maybe','no')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS feed_comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES feed_posts(id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES users(id),
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS feed_comments_post_idx ON feed_comments (post_id, created_at);
