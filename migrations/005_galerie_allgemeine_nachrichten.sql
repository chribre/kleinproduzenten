-- Migration 005: gallery on the provider page and messages without an offer

-- Gallery images, in upload order
CREATE TABLE profile_images (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,           -- file name in the upload folder (see src/uploads.ts)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX profile_images_user_idx ON profile_images (user_id, created_at);

-- General message from the provider page: a conversation without an offer.
-- is_general distinguishes it from conversations whose offer was deleted
-- (offer_id is empty there too). At most one general conversation per pair.
ALTER TABLE conversations ADD COLUMN is_general BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX conversations_general_idx ON conversations (provider_id, requester_id) WHERE is_general;
