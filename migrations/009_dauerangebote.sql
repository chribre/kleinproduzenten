-- Dauerangebote: Angebote, die es immer wieder gibt (Äpfel in der Saison, Ziegenkäse ganzjährig).
--
-- Ein Dauerangebot läuft nicht nach einer festen Laufzeit ab. Stattdessen gilt:
--   - Bestätigt die anbietende Person „Gibt es noch“, bleibt es 90 Tage sichtbar (ends_at).
--   - Nach 60 Tagen fragt „Meine Seite“ dezent nach. Ohne Antwort wird es nach 90 Tagen
--     ausgeblendet (nicht gelöscht) und kann mit einem Klick zurückgeholt werden.
--   - Mit Saison (z. B. August bis Oktober) ist es nur in diesen Monaten sichtbar.

ALTER TABLE offers ADD COLUMN is_permanent BOOLEAN NOT NULL DEFAULT false;
-- Monate 1–12; beide leer = ganzjährig. Von > bis heißt über den Jahreswechsel (z. B. 11 bis 2).
ALTER TABLE offers ADD COLUMN season_start SMALLINT CHECK (season_start BETWEEN 1 AND 12);
ALTER TABLE offers ADD COLUMN season_end SMALLINT CHECK (season_end BETWEEN 1 AND 12);

-- Liegt der heutige Monat in der Saison? Ohne Saison immer ja.
CREATE OR REPLACE FUNCTION in_saison(season_start SMALLINT, season_end SMALLINT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN season_start IS NULL OR season_end IS NULL THEN true
    WHEN season_start <= season_end
      THEN extract(month FROM now() AT TIME ZONE 'Europe/Berlin') BETWEEN season_start AND season_end
    ELSE extract(month FROM now() AT TIME ZONE 'Europe/Berlin') >= season_start
      OR extract(month FROM now() AT TIME ZONE 'Europe/Berlin') <= season_end
  END
$$;
