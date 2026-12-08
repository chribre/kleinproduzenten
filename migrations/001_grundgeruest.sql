-- Migration 001: Grundgerüst
--
-- Legt die ersten Tabellen an: Nutzerkonten, Anmeldesitzungen und Angebote.
-- Migrationen werden genau einmal ausgeführt (siehe src/migrate.ts) und
-- danach nie mehr geändert. Änderungen kommen immer als neue Datei 002_…

-- PostGIS bringt Datentypen und Funktionen für Orte auf der Erde mit.
CREATE EXTENSION IF NOT EXISTS postgis;

-- Nutzerkonten
CREATE TABLE users (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Kurzname für Adressen wie @gartenhof@ernte.dorf-a.de (später für die Föderation)
  username      TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,30}$'),
  display_name  TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  -- Nie das Passwort selbst speichern, nur einen Hash (siehe src/auth/passwords.ts)
  password_hash TEXT NOT NULL,
  is_admin      BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Anmeldesitzungen: Nach dem Login bekommt der Browser ein zufälliges Token
-- als Cookie. Hier steht, zu welchem Konto das Token gehört.
CREATE TABLE sessions (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL
);

-- Angebote
CREATE TABLE offers (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  description     TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL,             -- Schlüssel aus src/offers/categories.ts

  -- Menge, z. B. 8 kg oder 10 Stück
  quantity        NUMERIC(10, 2),
  unit            TEXT,

  -- Preis: 'vb' = Verhandlungsbasis, 'fixed' = fester Preis, 'free' = zu verschenken
  price_type      TEXT NOT NULL DEFAULT 'vb' CHECK (price_type IN ('vb', 'fixed', 'free')),
  price_cents     INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  price_per_unit  BOOLEAN NOT NULL DEFAULT false,

  -- Ort: der genaue Punkt bleibt privat auf dieser Instanz.
  -- Öffentlich gezeigt wird nur location_public (vergröbert, siehe src/offers/location.ts),
  -- außer die Anbietenden geben den genauen Ort ausdrücklich frei (Hofladen, Marktstand).
  location_exact   GEOGRAPHY(POINT, 4326) NOT NULL,
  location_public  GEOGRAPHY(POINT, 4326) NOT NULL,
  location_is_exact_public BOOLEAN NOT NULL DEFAULT false,
  place_name       TEXT NOT NULL DEFAULT '',  -- z. B. "Dorf A, Nordrand"
  pickup_info      TEXT NOT NULL DEFAULT '',  -- z. B. "Sa 9–12 Uhr am Gartentor"

  -- Laufzeit
  starts_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at          TIMESTAMPTZ NOT NULL,
  ask_before_expiry BOOLEAN NOT NULL DEFAULT true,

  -- 'active' = sichtbar, 'taken' = vergeben (von Hand beendet)
  -- "Abgelaufen" ist kein eigener Status: das ergibt sich aus ends_at.
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'taken')),

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CHECK (ends_at > starts_at)
);

-- Index für schnelle Kartenabfragen ("alle Angebote in diesem Ausschnitt")
CREATE INDEX offers_location_public_idx ON offers USING GIST (location_public);
CREATE INDEX offers_user_idx ON offers (user_id);
