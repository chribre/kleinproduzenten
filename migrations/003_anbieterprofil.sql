-- Migration 003: provider profile
--
-- Every account gets a public provider page (/username) with a description,
-- availability and location. As with offers, the location is stored
-- coarsened unless it is explicitly made public (farm shop).

ALTER TABLE users
  ADD COLUMN bio TEXT NOT NULL DEFAULT '',
  ADD COLUMN availability TEXT NOT NULL DEFAULT '',     -- e.g. "Sa 9–12 Uhr, sonst nach Absprache"
  ADD COLUMN place_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN location_exact GEOGRAPHY(POINT, 4326),     -- private, only for the person themselves
  ADD COLUMN location_public GEOGRAPHY(POINT, 4326),    -- public (coarsened or made public)
  ADD COLUMN location_is_exact_public BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN avatar_path TEXT;                          -- profile picture
