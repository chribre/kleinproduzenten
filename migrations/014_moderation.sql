-- Moderation: a role between admin and normal account, account type,
-- verified badges and warnings to accounts.

-- Moderators handle reports, approve applications, block accounts,
-- verify badges and send warnings. Admins grant the role.
ALTER TABLE users ADD COLUMN is_moderator BOOLEAN NOT NULL DEFAULT false;

-- Account type: privat (garden, hobby) or gewerblich (farm, business). Chosen in the profile.
ALTER TABLE users ADD COLUMN account_type TEXT NOT NULL DEFAULT 'privat'
  CHECK (account_type IN ('privat', 'gewerblich'));

-- Has moderation verified a profile badge (e.g. seen a certificate)?
ALTER TABLE user_badges ADD COLUMN verified BOOLEAN NOT NULL DEFAULT false;

-- Moderation warnings to an account. The person sees them on the dashboard
-- until they press "Verstanden"; moderation sees the whole history.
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
