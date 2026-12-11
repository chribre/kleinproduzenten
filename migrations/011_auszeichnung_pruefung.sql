-- Protected badges (e.g. "Bio", "Bioland") are shown nowhere until moderation
-- has verified them for the account. Others stay a self-declaration.
ALTER TABLE badges ADD COLUMN needs_check BOOLEAN NOT NULL DEFAULT false;

-- Existing badges that look like an organic or seal label: check them first
UPDATE badges SET needs_check = true
WHERE image_path IS NOT NULL OR (name || ' ' || filter_group) ~* '(bio|öko|oeko|eco|zertifi|siegel)';
