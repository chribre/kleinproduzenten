-- Custom CSS of the instance (instance settings).
-- Served as /instanz.css after the main stylesheet, so it can override it.
ALTER TABLE instance_settings ADD COLUMN custom_css TEXT NOT NULL DEFAULT '';
