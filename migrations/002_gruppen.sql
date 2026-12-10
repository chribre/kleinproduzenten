-- Groups: people on this instance who share offers among themselves
-- (friends, a garden club). Only within this instance, not federated.

CREATE TABLE groups (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  description  TEXT NOT NULL DEFAULT '',
  -- The founder invites people, removes members and requests, deletes the group
  owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Members. accepted = false: invited, not yet answered.
CREATE TABLE group_members (
  group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user_idx ON group_members (user_id);

-- Offer only for one group (NULL = for everyone). Such offers are never
-- federated. Deleting the group deletes them too, so they never become public.
ALTER TABLE offers ADD COLUMN group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE;

-- Requests within a group ("Suche Erdbeeren, wer hat?"), visible for 14 days
CREATE TABLE group_posts (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 300),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at     TIMESTAMPTZ NOT NULL DEFAULT now() + interval '14 days'
);
CREATE INDEX group_posts_group_idx ON group_posts (group_id, created_at);
