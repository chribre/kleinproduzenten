-- Badges get an optional link to an official page (e.g. of the seal).
-- The about page (/ueber#auszeichnungen) explains every badge.
ALTER TABLE badges ADD COLUMN url TEXT NOT NULL DEFAULT '';
