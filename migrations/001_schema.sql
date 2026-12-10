-- Migration 001: complete schema
--
-- Migrations run exactly once (see src/migrate.ts) and are never changed
-- afterwards. Changes always come as a new file 002_…, 003_…
--
-- Contents:
--   extensions and functions   PostGIS, suchform(), in_saison()
--   instance                   instance_settings (one row)
--   accounts                   users, sessions, invites, profile_images, follows
--   offers                     offers
--   messages                   conversations, messages
--   moderation and news        reports, warnings, news
--   badges                     badges, user_badges, offer_badges
--   federation                 remote_actors, remote_followers, remote_follows,
--                              connections, remote_offers, deliveries


-- ── Extensions and functions ──────────────────────────────────────────────

-- PostGIS provides data types and functions for places on earth.
CREATE EXTENSION IF NOT EXISTS postgis;

-- Search that tolerates umlauts and case. suchform() normalises a text:
--   lower case, ä/ae -> a, ö/oe -> o, ü/ue -> u, ß -> ss
-- So "Kaese" finds "Käse" and "apfel" finds "Äpfel".
-- src/offers/search.ts does the same for category names.
CREATE OR REPLACE FUNCTION suchform(text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT replace(
           translate(
             replace(replace(replace(lower($1), 'ae', 'a'), 'oe', 'o'), 'ue', 'u'),
             'äöü', 'aou'),
           'ß', 'ss')
$$;

-- Is the current month within the season of a permanent offer?
-- Months 1–12; without a season always true. start > end means across
-- new year (e.g. 11 to 2).
CREATE OR REPLACE FUNCTION in_saison(season_start SMALLINT, season_end SMALLINT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN season_start IS NULL OR season_end IS NULL THEN true
    WHEN season_start <= season_end
      THEN extract(month FROM now() AT TIME ZONE 'Europe/Berlin') BETWEEN season_start AND season_end
    ELSE extract(month FROM now() AT TIME ZONE 'Europe/Berlin') >= season_start
      OR extract(month FROM now() AT TIME ZONE 'Europe/Berlin') <= season_end
  END
$$;


-- ── Instance ──────────────────────────────────────────────────────────────

-- Settings of the instance, exactly one row (id = 1), changed by admins under /admin
CREATE TABLE instance_settings (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  registration_mode  TEXT NOT NULL DEFAULT 'offen'
                     CHECK (registration_mode IN ('offen', 'antrag', 'einladung', 'geschlossen')),
  -- Private instance: pages only for signed-in users, no federation at all
  is_private         BOOLEAN NOT NULL DEFAULT false,
  house_rules        TEXT NOT NULL DEFAULT '',
  imprint            TEXT NOT NULL DEFAULT '',  -- legal notice of the operators
  blocked_terms      TEXT NOT NULL DEFAULT '',  -- offers containing these are rejected, one per line
  custom_css         TEXT NOT NULL DEFAULT '',  -- served as /instanz.css after the main stylesheet

  -- Federation: key pair of the instance actor, and which servers we talk to.
  -- 'blocklist': all servers except blocked_domains
  -- 'allowlist': only servers in allowed_domains (blocked_domains still apply)
  public_key         TEXT,
  private_key        TEXT,
  federation_mode    TEXT NOT NULL DEFAULT 'blocklist' CHECK (federation_mode IN ('blocklist', 'allowlist')),
  blocked_domains    TEXT NOT NULL DEFAULT '',  -- one per line
  allowed_domains    TEXT NOT NULL DEFAULT ''   -- one per line
);
INSERT INTO instance_settings (id) VALUES (1);


-- ── Accounts ──────────────────────────────────────────────────────────────

CREATE TABLE users (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Short name for addresses like @gartenhof@ernte.dorf-a.de (federation)
  username      TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,30}$'),
  display_name  TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  -- Never store the password itself, only a hash (see src/auth/passwords.ts)
  password_hash TEXT NOT NULL,
  is_admin      BOOLEAN NOT NULL DEFAULT false,
  -- Moderators handle reports, approve applications, block accounts,
  -- verify badges and send warnings. Admins grant the role.
  is_moderator  BOOLEAN NOT NULL DEFAULT false,
  -- active = normal, pending = application not yet approved,
  -- blocked = cannot log in, offers invisible
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'blocked')),
  application_text TEXT NOT NULL DEFAULT '',  -- reason given when applying
  -- privat (garden, hobby) or gewerblich (farm, business), chosen in the profile
  account_type  TEXT NOT NULL DEFAULT 'privat' CHECK (account_type IN ('privat', 'gewerblich')),

  -- Public provider page (/username). As with offers, the location is shown
  -- coarsened unless it is explicitly made public (farm shop).
  bio           TEXT NOT NULL DEFAULT '',
  availability  TEXT NOT NULL DEFAULT '',     -- e.g. "Sa 9–12 Uhr, sonst nach Absprache"
  website       TEXT NOT NULL DEFAULT '',
  place_name    TEXT NOT NULL DEFAULT '',
  location_exact  GEOGRAPHY(POINT, 4326),     -- private, only for the person themselves
  location_public GEOGRAPHY(POINT, 4326),     -- public (coarsened or made public)
  location_is_exact_public BOOLEAN NOT NULL DEFAULT false,
  avatar_path   TEXT,                         -- profile picture

  -- ActivityPub key pair (created on first use, see src/federation/keys.ts)
  public_key    TEXT,
  private_key   TEXT,

  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Login sessions: after login the browser gets a random token as a cookie.
-- This table records which account the token belongs to.
CREATE TABLE sessions (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL
);

-- Invite codes for the registration mode "einladung"
CREATE TABLE invites (
  code        TEXT PRIMARY KEY,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  used_at     TIMESTAMPTZ
);

-- Gallery images on the provider page, in upload order
CREATE TABLE profile_images (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,           -- file name in the upload folder (see src/uploads.ts)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX profile_images_user_idx ON profile_images (user_id, created_at);

-- Following providers on this instance: follower sees the followee's offers
-- on their dashboard.
CREATE TABLE follows (
  follower_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ap_id        TEXT UNIQUE,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id);


-- ── Offers ────────────────────────────────────────────────────────────────

CREATE TABLE offers (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  description     TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL,             -- key from src/offers/categories.ts
  image_path      TEXT,                      -- uploaded image; without one a placeholder is shown

  -- Quantity, e.g. 8 kg or 10 pieces
  quantity        NUMERIC(10, 2),
  unit            TEXT,

  -- Price: 'vb' = negotiable, 'fixed' = fixed price, 'free' = free
  price_type      TEXT NOT NULL DEFAULT 'vb' CHECK (price_type IN ('vb', 'fixed', 'free')),
  price_cents     INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  price_per_unit  BOOLEAN NOT NULL DEFAULT false,

  -- Location: the exact point stays private on this instance.
  -- Only location_public is shown (coarsened, see src/offers/location.ts),
  -- unless the provider explicitly makes the exact place public (farm shop, market stall).
  location_exact   GEOGRAPHY(POINT, 4326) NOT NULL,
  location_public  GEOGRAPHY(POINT, 4326) NOT NULL,
  location_is_exact_public BOOLEAN NOT NULL DEFAULT false,
  place_name       TEXT NOT NULL DEFAULT '',  -- e.g. "Dorf A, Nordrand"
  pickup_info      TEXT NOT NULL DEFAULT '',  -- e.g. "Sa 9–12 Uhr am Gartentor"

  -- Duration
  starts_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at          TIMESTAMPTZ NOT NULL,
  ask_before_expiry BOOLEAN NOT NULL DEFAULT true,

  -- Permanent offers come back again and again (apples in season, goat cheese
  -- all year). Confirming "still available" keeps them visible for 90 days
  -- (ends_at); after 60 days the dashboard asks gently. With a season
  -- (months 1–12, see in_saison) they are only visible in those months.
  is_permanent     BOOLEAN NOT NULL DEFAULT false,
  season_start     SMALLINT CHECK (season_start BETWEEN 1 AND 12),
  season_end       SMALLINT CHECK (season_end BETWEEN 1 AND 12),

  -- 'active' = visible, 'taken' = given away (ended by hand)
  -- "Expired" is not a status of its own: it follows from ends_at.
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'taken')),
  hidden           BOOLEAN NOT NULL DEFAULT false,  -- hidden by moderation

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CHECK (ends_at > starts_at)
);
-- Index for fast map queries ("all offers in this area")
CREATE INDEX offers_location_public_idx ON offers USING GIST (location_public);
CREATE INDEX offers_user_idx ON offers (user_id);


-- ── Messages ──────────────────────────────────────────────────────────────

-- A conversation belongs to an offer and two people: the provider and the
-- requester, exactly one per offer and requester. A general conversation
-- (is_general, from the provider page) has no offer; at most one per pair.
CREATE TABLE conversations (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id      INTEGER REFERENCES offers(id) ON DELETE SET NULL, -- the conversation stays when the offer is deleted
  offer_title   TEXT NOT NULL,                                     -- title at the time of the request
  provider_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_general    BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (offer_id, requester_id),
  CHECK (provider_id <> requester_id)
);
CREATE INDEX conversations_provider_idx ON conversations (provider_id);
CREATE INDEX conversations_requester_idx ON conversations (requester_id);
CREATE UNIQUE INDEX conversations_general_idx ON conversations (provider_id, requester_id) WHERE is_general;

CREATE TABLE messages (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body             TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at          TIMESTAMPTZ,      -- when the recipient read it
  ap_id            TEXT UNIQUE       -- ActivityPub id of the message (reserved)
);
CREATE INDEX messages_conversation_idx ON messages (conversation_id, created_at);


-- ── Moderation and news ───────────────────────────────────────────────────

-- Reports about offers or accounts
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

-- Moderation warnings to an account. The person sees them on the dashboard
-- until they press "Verstanden"; moderation sees the whole history.
CREATE TABLE warnings (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  moderator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason       TEXT NOT NULL,
  message      TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at      TIMESTAMPTZ
);
CREATE INDEX warnings_user ON warnings (user_id);

-- News posts of the instance (Markdown)
CREATE TABLE news (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body        TEXT NOT NULL CHECK (length(body) <= 10000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ap_id       TEXT UNIQUE  -- ActivityPub id when federated by the instance actor
);


-- ── Badges ────────────────────────────────────────────────────────────────

-- Extra properties of providers and offers, e.g. "Öko-zertifiziert" or a
-- seal logo. Admins define which exist; providers pick their own
-- (self-declared), moderation can verify profile badges.
CREATE TABLE badges (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 40),
  description  TEXT NOT NULL DEFAULT '',
  image_path   TEXT,                      -- small image, e.g. a seal logo
  -- Shared name in the map filter, e.g. "Bio" for "Bioland" and
  -- "Öko-zertifiziert". Empty = not in the filter.
  filter_group TEXT NOT NULL DEFAULT ''
);

CREATE TABLE user_badges (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  verified BOOLEAN NOT NULL DEFAULT false,  -- checked by moderation (e.g. certificate seen)
  PRIMARY KEY (user_id, badge_id)
);

CREATE TABLE offer_badges (
  offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  PRIMARY KEY (offer_id, badge_id)
);


-- ── Federation (ActivityPub, see docs/foederation.md) ─────────────────────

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

-- Local accounts following actors on other servers (their offers: only for them)
CREATE TABLE remote_follows (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id    INTEGER NOT NULL REFERENCES remote_actors(id) ON DELETE CASCADE,
  follow_id   TEXT NOT NULL,          -- id of our Follow activity
  accepted    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, actor_id)
);

-- Other instances this instance follows ("connected instances")
CREATE TABLE connections (
  actor_id    INTEGER PRIMARY KEY REFERENCES remote_actors(id) ON DELETE CASCADE,
  follow_id   TEXT NOT NULL,          -- id of our Follow activity
  accepted    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Offers received from other servers, shown on the map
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
