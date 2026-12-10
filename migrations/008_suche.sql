-- Search that tolerates umlauts and case.
--
-- suchform() normalises a text:
--   lower case, ä/ae -> a, ö/oe -> o, ü/ue -> u, ß -> ss
-- So "Kaese" finds "Käse" and "apfel" finds "Äpfel".
-- src/offers/search.ts does the same for category names.

CREATE OR REPLACE FUNCTION suchform(text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT replace(
           translate(
             replace(replace(replace(lower($1), 'ae', 'a'), 'oe', 'o'), 'ue', 'u'),
             'äöü', 'aou'),
           'ß', 'ss')
$$;
