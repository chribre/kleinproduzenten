-- Moderation: eine Rolle zwischen Admin und normalem Konto, Kontoart,
-- geprüfte Auszeichnungen und Warnungen an Konten.

-- Moderierende dürfen Meldungen bearbeiten, Anträge freigeben, Konten sperren,
-- Auszeichnungen bestätigen und Warnungen schicken. Vergeben wird die Rolle vom Admin.
ALTER TABLE users ADD COLUMN is_moderator BOOLEAN NOT NULL DEFAULT false;

-- Kontoart: privat (Garten, Hobby) oder gewerblich (Hof, Betrieb). Im Profil wählbar.
ALTER TABLE users ADD COLUMN account_type TEXT NOT NULL DEFAULT 'privat'
  CHECK (account_type IN ('privat', 'gewerblich'));

-- Hat die Moderation eine Auszeichnung am Profil geprüft (z. B. Zertifikat gesehen)?
ALTER TABLE user_badges ADD COLUMN verified BOOLEAN NOT NULL DEFAULT false;

-- Warnungen der Moderation an ein Konto. Die Person sieht sie auf „Meine Seite“,
-- bis sie „Verstanden“ drückt; die Moderation sieht den ganzen Verlauf.
CREATE TABLE warnings (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  moderator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason       TEXT NOT NULL,
  message      TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at      TIMESTAMPTZ
);
CREATE INDEX warnings_user ON warnings (user_id);
