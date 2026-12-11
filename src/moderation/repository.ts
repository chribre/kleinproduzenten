// Database access for moderation only (see migrations/001_schema.sql):
// warnings to accounts, verifying badges, granting the role.
// Reports, applications and blocking live in src/admin/repository.ts.

import { sql } from '../db.ts';

// ---------- Warnings ----------

// Reasons to pick in the form. "sonstiges" (other) needs its own text.
export const WARNING_REASONS = {
  produkt: 'Falsches oder unzulässiges Produkt',
  kommunikation: 'Unangemessene Kommunikation',
  inhalt: 'Unangemessene Inhalte (Text oder Bild)',
  sonstiges: 'Sonstiges',
} as const;
export type WarningReason = keyof typeof WARNING_REASONS;

export type Warning = {
  id: number;
  reason: WarningReason;
  message: string;
  created_at: Date;
  read_at: Date | null;
  user_name: string;
  username: string;
  moderator_name: string | null;
};

export async function createWarning(userId: number, moderatorId: number, reason: WarningReason, message: string): Promise<void> {
  await sql`
    INSERT INTO warnings (user_id, moderator_id, reason, message)
    VALUES (${userId}, ${moderatorId}, ${reason}, ${message})
  `;
}

// History for moderation: newest first
export async function listWarnings(): Promise<Warning[]> {
  return sql<Warning[]>`
    SELECT warnings.id, warnings.reason, warnings.message, warnings.created_at, warnings.read_at,
           users.display_name AS user_name, users.username, moderators.display_name AS moderator_name
    FROM warnings
    JOIN users ON users.id = warnings.user_id
    LEFT JOIN users AS moderators ON moderators.id = warnings.moderator_id
    ORDER BY warnings.created_at DESC
    LIMIT 100
  `;
}

// Unacknowledged warnings of a person (for the dashboard)
export async function unreadWarnings(userId: number): Promise<Warning[]> {
  return sql<Warning[]>`
    SELECT warnings.id, warnings.reason, warnings.message, warnings.created_at, warnings.read_at,
           '' AS user_name, '' AS username, NULL AS moderator_name
    FROM warnings
    WHERE user_id = ${userId} AND read_at IS NULL
    ORDER BY created_at
  `;
}

// "Verstanden" (understood): only your own warning can be acknowledged
export async function markWarningRead(warningId: number, userId: number): Promise<void> {
  await sql`UPDATE warnings SET read_at = now() WHERE id = ${warningId} AND user_id = ${userId}`;
}

// ---------- Verifying badges ----------

export type BadgeClaim = {
  user_id: number;
  badge_id: number;
  verified: boolean;
  needs_check: boolean; // hidden everywhere until verified
  badge_name: string;
  display_name: string;
  username: string;
};

// Protected badges (needs_check) providers gave themselves; unchecked ones first.
// Other badges are a self-declaration and never checked.
export async function listBadgeClaims(): Promise<BadgeClaim[]> {
  return sql<BadgeClaim[]>`
    SELECT user_badges.user_id, user_badges.badge_id, user_badges.verified, badges.needs_check,
           badges.name AS badge_name, users.display_name, users.username
    FROM user_badges
    JOIN badges ON badges.id = user_badges.badge_id
    JOIN users ON users.id = user_badges.user_id
    WHERE badges.needs_check
    ORDER BY user_badges.verified, badges.name, users.display_name
  `;
}

export async function setBadgeVerified(userId: number, badgeId: number, verified: boolean): Promise<void> {
  await sql`
    UPDATE user_badges SET verified = ${verified}
    WHERE user_id = ${userId} AND badge_id = ${badgeId}
      AND badge_id IN (SELECT id FROM badges WHERE needs_check)
  `;
}

// ---------- Finding an account from an input field ----------

// The forms have a text field with a suggestion list (<datalist>). Picking gives
// "@username"; typing the username without @ or the exact display name (if
// unique) works too. Returns the account id.
export async function findAccountId(text: string): Promise<number | null> {
  const input = text.trim();
  if (!input) return null;
  const username = input.replace(/^@/, '').toLowerCase();
  const rows = await sql<{ id: number }[]>`
    SELECT id FROM users WHERE username = ${username}
    UNION ALL
    SELECT id FROM users WHERE lower(display_name) = lower(${input})
      AND (SELECT count(*) FROM users WHERE lower(display_name) = lower(${input})) = 1
    LIMIT 1
  `;
  return rows[0]?.id ?? null;
}

// ---------- Granting the role (admins only) ----------

export async function setModerator(userId: number, isModerator: boolean): Promise<void> {
  await sql`UPDATE users SET is_moderator = ${isModerator} WHERE id = ${userId}`;
}
