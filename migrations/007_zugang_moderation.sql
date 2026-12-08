-- Migration 007: Zugang und Moderation (Meilenstein 2)
--
-- instance_settings  Einstellungen der Instanz, genau eine Zeile (id = 1).
--                    Admins ändern sie im Adminpanel (/admin).
-- users.status       active = normal, pending = Antrag noch nicht freigegeben,
--                    blocked = gesperrt (kann sich nicht anmelden, Angebote unsichtbar)
-- invites            Einladungscodes für den Registrierungsmodus "nur mit Einladung"
-- reports            Meldungen von Angeboten oder Konten
-- offers.hidden      von Admins ausgeblendetes Angebot
-- news               Neuigkeiten der Instanzleitung

CREATE TABLE instance_settings (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  registration_mode  TEXT NOT NULL DEFAULT 'offen'
                     CHECK (registration_mode IN ('offen', 'antrag', 'einladung', 'geschlossen')),
  house_rules        TEXT NOT NULL DEFAULT '',
  imprint            TEXT NOT NULL DEFAULT '',  -- Impressum (Pflichtangaben der Betreibenden)
  blocked_terms      TEXT NOT NULL DEFAULT ''   -- Ausschlussliste, ein Begriff pro Zeile
);
INSERT INTO instance_settings (id) VALUES (1);

ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'pending', 'blocked'));
ALTER TABLE users ADD COLUMN application_text TEXT NOT NULL DEFAULT ''; -- Begründung beim Antrag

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
  offer_id     INTEGER REFERENCES offers(id) ON DELETE CASCADE,   -- gemeldetes Angebot, oder
  user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,    -- gemeldetes Konto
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
  ap_id       TEXT UNIQUE  -- später: als Beitrag des Instanz-Akteurs föderiert
);
