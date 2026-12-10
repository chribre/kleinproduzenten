-- Badges can have a small image (e.g. a seal logo),
-- and providers can give their own website.

ALTER TABLE badges ADD COLUMN image_path TEXT;
ALTER TABLE users ADD COLUMN website TEXT NOT NULL DEFAULT '';
