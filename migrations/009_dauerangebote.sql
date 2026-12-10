-- Permanent offers: offers that come back again and again (apples in season, goat cheese all year).
--
-- A permanent offer does not expire after a fixed duration. Instead:
--   - When the provider confirms "still available", it stays visible for 90 days (ends_at).
--   - After 60 days the dashboard asks gently. Without an answer it is hidden after 90 days
--     (not deleted) and can be brought back with one click.
--   - With a season (e.g. August to October) it is only visible in those months.

ALTER TABLE offers ADD COLUMN is_permanent BOOLEAN NOT NULL DEFAULT false;
-- Months 1–12; both empty = all year. start > end means across new year (e.g. 11 to 2).
ALTER TABLE offers ADD COLUMN season_start SMALLINT CHECK (season_start BETWEEN 1 AND 12);
ALTER TABLE offers ADD COLUMN season_end SMALLINT CHECK (season_end BETWEEN 1 AND 12);

-- Is the current month within the season? Always true without a season.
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
