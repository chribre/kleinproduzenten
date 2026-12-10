-- Migration 007: access control and moderation
--
-- instance_settings  settings of the instance, exactly one row (id = 1),
--                    changed by admins under /admin
-- users.status       active = normal, pending = application not yet approved,
--                    blocked = cannot log in, offers invisible
-- invites            invite codes for the registration mode "einladung"
-- reports            reports about offers or accounts
-- offers.hidden      offer hidden by moderation
-- news               news posts of the instance

CREATE TABLE instance_settings (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  registration_mode  TEXT NOT NULL DEFAULT 'offen'
                     CHECK (registration_mode IN ('offen', 'antrag', 'einladung', 'geschlossen')),
  house_rules        TEXT NOT NULL DEFAULT '',
  imprint            TEXT NOT NULL DEFAULT '',  -- imprint (legal notice of the operators)
  blocked_terms      TEXT NOT NULL DEFAULT ''   -- blocked terms, one per line
);
INSERT INTO instance_settings (id) VALUES (1);

ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'pending', 'blocked'));
ALTER TABLE users ADD COLUMN application_text TEXT NOT NULL DEFAULT ''; -- reason given when applying

CREATE TABLE invites (
  code        TEXT PRIMARY KEY,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  used_at     TIMESTAMPTZ
);

CREATE TABLE reports (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  offer_id     INTEGER REFERENCES offers(id) ON DELETE CASCADE,   -- reported offer, or
  user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,    -- reported account
  reason       TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ,
  CHECK (offer_id IS NOT NULL OR user_id IS NOT NULL)
);

ALTER TABLE offers ADD COLUMN hidden BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE news (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body        TEXT NOT NULL CHECK (length(body) <= 10000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ap_id       TEXT UNIQUE  -- ActivityPub id when federated by the instance actor
);
