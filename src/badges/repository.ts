// Auszeichnungen (siehe migrations/010_auszeichnungen.sql).
// Admins pflegen die Liste, Anbietende wählen für Profil und Angebote aus.

import { sql } from '../db.ts';

export type Badge = { id: number; name: string; description: string };

export async function listBadges(): Promise<Badge[]> {
  return sql<Badge[]>`SELECT id, name, description FROM badges ORDER BY name`;
}

export async function createBadge(name: string, description: string): Promise<void> {
  await sql`INSERT INTO badges (name, description) VALUES (${name}, ${description}) ON CONFLICT (name) DO NOTHING`;
}

// Löscht die Auszeichnung auch bei allen Profilen und Angeboten (ON DELETE CASCADE)
export async function deleteBadge(badgeId: number): Promise<void> {
  await sql`DELETE FROM badges WHERE id = ${badgeId}`;
}

export async function getUserBadgeIds(userId: number): Promise<number[]> {
  const rows = await sql<{ badge_id: number }[]>`SELECT badge_id FROM user_badges WHERE user_id = ${userId}`;
  return rows.map((row) => row.badge_id);
}

export async function getOfferBadgeIds(offerId: number): Promise<number[]> {
  const rows = await sql<{ badge_id: number }[]>`SELECT badge_id FROM offer_badges WHERE offer_id = ${offerId}`;
  return rows.map((row) => row.badge_id);
}

// Auswahl speichern: erst alle entfernen, dann die gewählten eintragen.
// Unbekannte Nummern werden ignoriert (sie stehen nicht in badges).
export async function setUserBadges(userId: number, badgeIds: number[]): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`DELETE FROM user_badges WHERE user_id = ${userId}`;
    if (badgeIds.length > 0) {
      await tx`
        INSERT INTO user_badges (user_id, badge_id)
        SELECT ${userId}, id FROM badges WHERE id IN ${tx(badgeIds)}
      `;
    }
  });
}

export async function setOfferBadges(offerId: number, badgeIds: number[]): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`DELETE FROM offer_badges WHERE offer_id = ${offerId}`;
    if (badgeIds.length > 0) {
      await tx`
        INSERT INTO offer_badges (offer_id, badge_id)
        SELECT ${offerId}, id FROM badges WHERE id IN ${tx(badgeIds)}
      `;
    }
  });
}

// Gewählte Auszeichnungen aus einem Formular lesen (Feld "badge", mehrfach möglich)
export function badgeIdsFrom(value: unknown): number[] {
  const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return list.map(Number).filter((n) => Number.isInteger(n) && n > 0);
}
