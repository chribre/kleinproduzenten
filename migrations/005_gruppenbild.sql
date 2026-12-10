-- Groups get an optional picture (avatar), uploaded by the founder.
-- Path in UPLOAD_DIR like offer photos; NULL = first letter of the name.
ALTER TABLE groups ADD COLUMN image_path TEXT;
