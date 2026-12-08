-- Migration 002: Bild pro Angebot
--
-- image_path zeigt auf eine hochgeladene Bilddatei. Solange es noch keinen
-- Upload gibt (oder niemand ein Bild hochlädt), bleibt das Feld leer und die
-- Seite zeigt ein Platzhalterbild passend zur Kategorie.

ALTER TABLE offers ADD COLUMN image_path TEXT;
