-- Migration 005: Bildergalerie auf der Anbieterseite und Nachrichten ohne Angebot

-- Bilder der Galerie, in der Reihenfolge des Hochladens
CREATE TABLE profile_images (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,           -- Dateiname im Upload-Ordner (siehe src/uploads.ts)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX profile_images_user_idx ON profile_images (user_id, created_at);

-- Allgemeine Nachricht von der Anbieterseite aus: ein Gespräch ohne Angebot.
-- is_general unterscheidet es von Gesprächen, deren Angebot gelöscht wurde
-- (dort ist offer_id ebenfalls leer). Pro Paar gibt es höchstens ein allgemeines Gespräch.
ALTER TABLE conversations ADD COLUMN is_general BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX conversations_general_idx ON conversations (provider_id, requester_id) WHERE is_general;
