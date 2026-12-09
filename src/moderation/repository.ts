// Datenbankzugriffe nur für die Moderation (siehe migrations/014_moderation.sql):
// Warnungen an Konten, Prüfen von Auszeichnungen, Rolle vergeben.
// Meldungen, Anträge und Sperren stehen in src/admin/repository.ts.

import { sql } from '../db.ts';

// ---------- Warnungen ----------

// Gründe zur Auswahl im Formular. "sonstiges" braucht einen eigenen Text.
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

// Verlauf für die Moderation: die neuesten zuerst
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

// Noch nicht bestätigte Warnungen einer Person (für „Meine Seite“)
export async function unreadWarnings(userId: number): Promise<Warning[]> {
  return sql<Warning[]>`
    SELECT warnings.id, warnings.reason, warnings.message, warnings.created_at, warnings.read_at,
           '' AS user_name, '' AS username, NULL AS moderator_name
    FROM warnings
    WHERE user_id = ${userId} AND read_at IS NULL
    ORDER BY created_at
  `;
}

// „Verstanden“: nur die eigene Warnung kann bestätigt werden
export async function markWarningRead(warningId: number, userId: number): Promise<void> {
  await sql`UPDATE warnings SET read_at = now() WHERE id = ${warningId} AND user_id = ${userId}`;
}

// ---------- Auszeichnungen prüfen ----------

export type BadgeClaim = {
  user_id: number;
  badge_id: number;
  verified: boolean;
  badge_name: string;
  display_name: string;
  username: string;
};

// Alle Auszeichnungen, die sich Anbietende am Profil gegeben haben; ungeprüfte zuerst
export async function listBadgeClaims(): Promise<BadgeClaim[]> {
  return sql<BadgeClaim[]>`
    SELECT user_badges.user_id, user_badges.badge_id, user_badges.verified,
           badges.name AS badge_name, users.display_name, users.username
    FROM user_badges
    JOIN badges ON badges.id = user_badges.badge_id
    JOIN users ON users.id = user_badges.user_id
    ORDER BY user_badges.verified, badges.name, users.display_name
  `;
}

export async function setBadgeVerified(userId: number, badgeId: number, verified: boolean): Promise<void> {
  await sql`UPDATE user_badges SET verified = ${verified} WHERE user_id = ${userId} AND badge_id = ${badgeId}`;
}

// ---------- Konto aus einem Eingabefeld finden ----------

// Die Formulare haben ein Textfeld mit Vorschlagsliste (<datalist>). Gewählt wird
// „@benutzername“; getippt werden kann auch der Benutzername ohne @ oder der
// genaue Anzeigename (wenn er nur einmal vorkommt). Gibt die Nummer des Kontos zurück.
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

// ---------- Rolle vergeben (nur Admins) ----------

export async function setModerator(userId: number, isModerator: boolean): Promise<void> {
  await sql`UPDATE users SET is_moderator = ${isModerator} WHERE id = ${userId}`;
}
