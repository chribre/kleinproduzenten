-- Migration 006: Anbietern folgen
--
-- Eine Zeile bedeutet: follower folgt followee. Wer folgt, sieht die Angebote
-- der gefolgten Person in seiner Übersicht.
--
-- Vorbereitet für die Föderation: Folgen ist bei ActivityPub eine "Follow"-
-- Aktivität (so funktioniert auch Folgen bei Mastodon). ap_id ist dann die
-- weltweit eindeutige Adresse dieser Aktivität.

CREATE TABLE follows (
  follower_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ap_id        TEXT UNIQUE,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);

CREATE INDEX follows_followee_idx ON follows (followee_id);
