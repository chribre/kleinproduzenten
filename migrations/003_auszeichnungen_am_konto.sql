-- Badges belong to the whole account, no longer to single offers:
-- badges chosen on an offer move to its provider's profile.
INSERT INTO user_badges (user_id, badge_id)
SELECT DISTINCT offers.user_id, offer_badges.badge_id
FROM offer_badges JOIN offers ON offers.id = offer_badges.offer_id
ON CONFLICT DO NOTHING;
DROP TABLE offer_badges;

-- Group requests: at most 160 characters (like a text message)
ALTER TABLE group_posts DROP CONSTRAINT group_posts_body_check;
ALTER TABLE group_posts ADD CONSTRAINT group_posts_body_check CHECK (length(body) BETWEEN 1 AND 160);
