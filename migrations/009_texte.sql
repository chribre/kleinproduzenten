-- Introduction on the page "Über", edited under /admin.
-- Empty = use the default text from texte/ueber.txt (same for house_rules
-- and texte/hausregeln.txt), see src/admin/texts.ts.
ALTER TABLE instance_settings ADD COLUMN about_text TEXT NOT NULL DEFAULT '';
