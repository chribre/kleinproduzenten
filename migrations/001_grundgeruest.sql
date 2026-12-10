-- Migration 001: base schema
--
-- Creates the first tables: accounts, login sessions and offers.
-- Migrations run exactly once (see src/migrate.ts) and are never changed
-- afterwards. Changes always come as a new file 002_…

-- PostGIS provides data types and functions for places on earth.
CREATE EXTENSION IF NOT EXISTS postgis;

-- Accounts
CREATE TABLE users (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Short name for addresses like @gartenhof@ernte.dorf-a.de (federation)
  username      TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,30}$'),
  display_name  TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  -- Never store the password itself, only a hash (see src/auth/passwords.ts)
  password_hash TEXT NOT NULL,
  is_admin      BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Login sessions: after login the browser gets a random token as a cookie.
-- This table records which account the token belongs to.
CREATE TABLE sessions (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL
);

-- Offers
CREATE TABLE offers (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  description     TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL,             -- key from src/offers/categories.ts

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

  -- 'active' = visible, 'taken' = given away (ended by hand)
  -- "Expired" is not a status of its own: it follows from ends_at.
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'taken')),

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CHECK (ends_at > starts_at)
);

-- Index for fast map queries ("all offers in this area")
CREATE INDEX offers_location_public_idx ON offers USING GIST (location_public);
CREATE INDEX offers_user_idx ON offers (user_id);
