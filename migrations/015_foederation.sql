-- Federation via ActivityPub (see docs/foederation.md).
--
-- Every account and the instance itself are ActivityPub actors with an RSA
-- key pair; requests to other servers are signed with it (HTTP Signatures).

ALTER TABLE users ADD COLUMN public_key TEXT;
ALTER TABLE users ADD COLUMN private_key TEXT;

ALTER TABLE instance_settings ADD COLUMN public_key TEXT;
ALTER TABLE instance_settings ADD COLUMN private_key TEXT;
-- Domains we do not talk to, one per line
ALTER TABLE instance_settings ADD COLUMN blocked_domains TEXT NOT NULL DEFAULT '';

-- Actors on other servers we know about (cached profile and public key)
CREATE TABLE remote_actors (
  id            SERIAL PRIMARY KEY,
  uri           TEXT NOT NULL UNIQUE,
  domain        TEXT NOT NULL,
  type          TEXT NOT NULL,
  username      TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL DEFAULT '',
  url           TEXT NOT NULL DEFAULT '',
  inbox         TEXT NOT NULL,
  shared_inbox  TEXT,
  public_key    TEXT NOT NULL,
  fetched_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Remote actors following a local account (user_id) or the instance (user_id NULL)
CREATE TABLE remote_followers (
  actor_id    INTEGER NOT NULL REFERENCES remote_actors(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX remote_followers_unique ON remote_followers (actor_id, COALESCE(user_id, 0));

-- Other instances this instance follows ("connected instances")
CREATE TABLE connections (
  actor_id    INTEGER PRIMARY KEY REFERENCES remote_actors(id) ON DELETE CASCADE,
  follow_id   TEXT NOT NULL,          -- id of our Follow activity
  accepted    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Offers received from connected instances, shown on the map
CREATE TABLE remote_offers (
  id            SERIAL PRIMARY KEY,
  ap_id         TEXT NOT NULL UNIQUE,
  actor_id      INTEGER NOT NULL REFERENCES remote_actors(id) ON DELETE CASCADE,
  domain        TEXT NOT NULL,
  url           TEXT NOT NULL,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL,
  price         TEXT NOT NULL DEFAULT '',      -- formatted, e.g. "2,50 € pro kg"
  is_free       BOOLEAN NOT NULL DEFAULT false,
  place_name    TEXT NOT NULL DEFAULT '',
  location      GEOGRAPHY(POINT, 4326) NOT NULL,
  published     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ NOT NULL
);
CREATE INDEX remote_offers_location_idx ON remote_offers USING GIST (location);

-- Outgoing activities waiting to be delivered (retried with increasing pauses)
CREATE TABLE deliveries (
  id           SERIAL PRIMARY KEY,
  inbox        TEXT NOT NULL,
  user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,  -- signing actor; NULL = instance
  body         TEXT NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 0,
  next_try_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX deliveries_due_idx ON deliveries (next_try_at);
