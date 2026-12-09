-- Eigenes CSS der Instanz (im Adminpanel unter „Einstellungen“).
-- Wird als /instanz.css nach dem Haupt-Stylesheet geladen und kann es überschreiben.
ALTER TABLE instance_settings ADD COLUMN custom_css TEXT NOT NULL DEFAULT '';
