-- Auszeichnungen können ein kleines Bild haben (z. B. das Logo eines Gütesiegels),
-- und Anbietende können eine eigene Webseite angeben.

ALTER TABLE badges ADD COLUMN image_path TEXT;
ALTER TABLE users ADD COLUMN website TEXT NOT NULL DEFAULT '';
