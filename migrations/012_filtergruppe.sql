-- Badges can appear in the map filter under a shared name,
-- e.g. "Bioland" and "Öko-zertifiziert" both under "Bio".
-- Empty = not in the filter.
ALTER TABLE badges ADD COLUMN filter_group TEXT NOT NULL DEFAULT '';
