-- Account security: email confirmation, password reset and two-factor login.
-- Both are optional: confirmation mails only go out when SMTP is configured
-- (see src/mail.ts), and everyone switches on two-factor login themselves.

-- false only for accounts that registered while mail was configured and have
-- not clicked the link yet. Existing accounts count as confirmed.
ALTER TABLE users ADD COLUMN email_confirmed BOOLEAN NOT NULL DEFAULT true;

-- Two-factor login (src/auth/two-factor.ts). NULL = switched off.
ALTER TABLE users ADD COLUMN totp_secret TEXT;
-- Last time step whose code was used, so a code works only once
ALTER TABLE users ADD COLUMN totp_last_step BIGINT;

-- Recovery codes in case the phone is lost. Each works once.
-- Only a hash is stored, like passwords.
CREATE TABLE recovery_codes (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  PRIMARY KEY (user_id, code_hash)
);

-- Links sent by mail: confirm the address, set a new password.
-- Only a hash of the token is stored, so a database leak reveals no links.
CREATE TABLE email_tokens (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL CHECK (purpose IN ('confirm', 'reset')),
  expires_at  TIMESTAMPTZ NOT NULL
);

-- A session that still waits for the code from the app after the password
-- was correct. It does not count as signed in (see loadUser).
ALTER TABLE sessions ADD COLUMN needs_code BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE sessions ADD COLUMN code_attempts SMALLINT NOT NULL DEFAULT 0;
