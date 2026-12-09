-- Suche, die bei Umlauten und Groß-/Kleinschreibung tolerant ist.
--
-- suchform() bringt einen Text in eine einheitliche Form:
--   klein geschrieben, ä/ae -> a, ö/oe -> o, ü/ue -> u, ß -> ss
-- So findet „Kaese“ auch „Käse“ und „apfel“ auch „Äpfel“.
-- Dieselbe Umwandlung gibt es in src/offers/search.ts für die Kategorienamen.

CREATE OR REPLACE FUNCTION suchform(text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT replace(
           translate(
             replace(replace(replace(lower($1), 'ae', 'a'), 'oe', 'o'), 'ue', 'u'),
             'äöü', 'aou'),
           'ß', 'ss')
$$;
