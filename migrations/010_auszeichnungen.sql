-- Auszeichnungen: zusätzliche Eigenschaften von Anbietenden und Angeboten,
-- z. B. „Öko-zertifiziert“ oder „Naturnaher Garten“.
--
-- Admins legen im Adminpanel fest, welche Auszeichnungen es gibt.
-- Anbietende wählen selbst aus, welche für ihr Profil oder ein Angebot gelten
-- (Selbstauskunft). Angezeigt werden sie als kleine Abzeichen.

CREATE TABLE badges (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 40),
  description TEXT NOT NULL DEFAULT ''
);

-- Auszeichnungen eines Anbieterprofils
CREATE TABLE user_badges (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, badge_id)
);

-- Auszeichnungen eines einzelnen Angebots
CREATE TABLE offer_badges (
  offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  PRIMARY KEY (offer_id, badge_id)
);
