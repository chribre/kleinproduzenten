-- Accounts of this instance following actors on other servers, and the
-- admin rule which other servers this instance talks to at all.

CREATE TABLE remote_follows (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id    INTEGER NOT NULL REFERENCES remote_actors(id) ON DELETE CASCADE,
  follow_id   TEXT NOT NULL,          -- id of our Follow activity
  accepted    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, actor_id)
);

-- 'blocklist': all servers except blocked_domains
-- 'allowlist': only servers in allowed_domains
ALTER TABLE instance_settings ADD COLUMN federation_mode TEXT NOT NULL DEFAULT 'blocklist'
  CHECK (federation_mode IN ('blocklist', 'allowlist'));
ALTER TABLE instance_settings ADD COLUMN allowed_domains TEXT NOT NULL DEFAULT '';

-- Private instance: pages only for signed-in users, no federation at all
ALTER TABLE instance_settings ADD COLUMN is_private BOOLEAN NOT NULL DEFAULT false;
