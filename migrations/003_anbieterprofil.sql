-- Migration 003: Anbieterprofil
--
-- Jedes Konto bekommt eine öffentliche Anbieterseite (/benutzername) mit
-- Beschreibung, Verfügbarkeitszeiten und Ort. Der Ort wird wie bei Angeboten
-- vergröbert gespeichert, außer er ist ausdrücklich freigegeben (Hofladen).

ALTER TABLE users
  ADD COLUMN bio TEXT NOT NULL DEFAULT '',
  ADD COLUMN availability TEXT NOT NULL DEFAULT '',     -- z. B. "Sa 9–12 Uhr, sonst nach Absprache"
  ADD COLUMN place_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN location_exact GEOGRAPHY(POINT, 4326),     -- privat, nur für die Person selbst
  ADD COLUMN location_public GEOGRAPHY(POINT, 4326),    -- öffentlich (vergröbert oder freigegeben)
  ADD COLUMN location_is_exact_public BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN avatar_path TEXT;                          -- Profilbild, kommt mit dem Bild-Upload
