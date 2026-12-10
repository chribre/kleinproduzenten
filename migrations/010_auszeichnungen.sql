-- Badges: extra properties of providers and offers,
-- e.g. "Öko-zertifiziert" or "Naturnaher Garten".
--
-- Admins define which badges exist (instance settings).
-- Providers pick the ones that apply to their profile or an offer
-- (self-declared). They are shown as small pills.

CREATE TABLE badges (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 40),
  description TEXT NOT NULL DEFAULT ''
);

-- Badges of a provider profile
CREATE TABLE user_badges (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, badge_id)
);

-- Badges of a single offer
CREATE TABLE offer_badges (
  offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  PRIMARY KEY (offer_id, badge_id)
);
