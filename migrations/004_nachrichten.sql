-- Migration 004: messages
--
-- A conversation belongs to an offer and two people: the provider and the
-- requester. There is exactly one conversation per offer and requester.
-- ap_id is reserved for federated direct messages (ActivityPub id).

CREATE TABLE conversations (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id      INTEGER REFERENCES offers(id) ON DELETE SET NULL, -- the conversation stays when the offer is deleted
  offer_title   TEXT NOT NULL,                                     -- title at the time of the request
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
  read_at          TIMESTAMPTZ,      -- when the recipient read it
  ap_id            TEXT UNIQUE       -- ActivityPub id of the message (reserved)
);

CREATE INDEX messages_conversation_idx ON messages (conversation_id, created_at);
CREATE INDEX conversations_provider_idx ON conversations (provider_id);
CREATE INDEX conversations_requester_idx ON conversations (requester_id);
