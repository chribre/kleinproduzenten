-- Migration 002: one image per offer
--
-- image_path points to an uploaded image file. Without an image the page
-- shows a placeholder in the category colour.

ALTER TABLE offers ADD COLUMN image_path TEXT;
