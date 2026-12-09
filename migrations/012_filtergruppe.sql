-- Auszeichnungen können im Kartenfilter unter einem gemeinsamen Namen erscheinen,
-- z. B. „Bioland“ und „Öko-zertifiziert“ beide unter „Bio“.
-- Leer = erscheint nicht im Filter.
ALTER TABLE badges ADD COLUMN filter_group TEXT NOT NULL DEFAULT '';
