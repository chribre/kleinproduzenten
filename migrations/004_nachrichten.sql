-- Migration 004: Nachrichten
--
-- Ein Gespräch (conversation) gehört zu einem Angebot und zwei Personen:
-- der anbietenden (provider) und der anfragenden (requester). Pro Angebot und
-- anfragender Person gibt es genau ein Gespräch.
--
-- Vorbereitet für die Föderation: Jede Nachricht wird später als ActivityPub
-- "Note" verschickt, direkt an eine Person adressiert (wie eine Direktnachricht
-- bei Mastodon). ap_id ist dann die weltweit eindeutige Adresse der Nachricht.

CREATE TABLE conversations (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id      INTEGER REFERENCES offers(id) ON DELETE SET NULL, -- Gespräch bleibt, wenn das Angebot gelöscht wird
  offer_title   TEXT NOT NULL,                                     -- Titel zum Zeitpunkt der Anfrage
  provider_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (offer_id, requester_id),
  CHECK (provider_id <> requester_id)
);

CREATE TABLE messages (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body             TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at          TIMESTAMPTZ,      -- wann die empfangende Person sie gelesen hat
  ap_id            TEXT UNIQUE       -- später: ActivityPub-Adresse der Nachricht
);

CREATE INDEX messages_conversation_idx ON messages (conversation_id, created_at);
CREATE INDEX conversations_provider_idx ON conversations (provider_id);
CREATE INDEX conversations_requester_idx ON conversations (requester_id);
