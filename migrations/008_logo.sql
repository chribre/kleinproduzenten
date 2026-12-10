-- Logo of the instance (uploaded under /admin): shown next to the name in the
-- header and used as favicon, home screen icon and preview image.
-- NULL = no logo, everything looks as before.
ALTER TABLE instance_settings ADD COLUMN logo_path TEXT;
