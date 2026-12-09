// Auszeichnungen (siehe migrations/010_auszeichnungen.sql).
// Admins pflegen die Liste, Anbietende wählen für Profil und Angebote aus.

import { sql } from '../db.ts';

export type Badge = { id: number; name: string; description: string; image_path: string | null; filter_group: string };

// So kommen Auszeichnungen an Profilen und Angeboten an: Name, (vielleicht) Bild und
// ob die Moderation sie geprüft hat (nur bei Auszeichnungen am Profil möglich)
export type BadgeLabel = { name: string; image: string | null; verified: boolean };

// Auszeichnungen einer Person bzw. eines Angebots als JSON-Liste [{ name, image, verified }],
// für SELECT-Abfragen, in denen "users" bzw. "offers" vorkommt
export const userBadgesJson = sql`(
  SELECT COALESCE(json_agg(json_build_object('name', badges.name, 'image', badges.image_path, 'verified', user_badges.verified) ORDER BY badges.name), '[]')
  FROM user_badges JOIN badges ON badges.id = user_badges.badge_id WHERE user_badges.user_id = users.id
)`;
export const offerBadgesJson = sql`(
  SELECT COALESCE(json_agg(json_build_object('name', badges.name, 'image', badges.image_path, 'verified', false) ORDER BY badges.name), '[]')
  FROM offer_badges JOIN badges ON badges.id = offer_badges.badge_id WHERE offer_badges.offer_id = offers.id
)`;

export async function listBadges(): Promise<Badge[]> {
  return sql<Badge[]>`SELECT id, name, description, image_path, filter_group FROM badges ORDER BY name`;
}

// Namen für den Kartenfilter (z. B. „Bio“, „Naturnaher Garten“), jeder nur einmal
export async function listFilterGroups(): Promise<string[]> {
  const rows = await sql<{ filter_group: string }[]>`
    SELECT DISTINCT filter_group FROM badges WHERE filter_group <> '' ORDER BY filter_group
  `;
  return rows.map((row) => row.filter_group);
}

export async function createBadge(name: string, description: string, imagePath: string | null, filterGroup: string): Promise<void> {
  await sql`
    INSERT INTO badges (name, description, image_path, filter_group) VALUES (${name}, ${description}, ${imagePath}, ${filterGroup})
    ON CONFLICT (name) DO NOTHING
  `;
}

// Löscht die Auszeichnung auch bei allen Profilen und Angeboten (ON DELETE CASCADE).
// Gibt das Bild zurück, damit die Datei gelöscht werden kann.
export async function deleteBadge(badgeId: number): Promise<string | null> {
  const rows = await sql<{ image_path: string | null }[]>`DELETE FROM badges WHERE id = ${badgeId} RETURNING image_path`;
  return rows[0]?.image_path ?? null;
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
// Nur abgewählte löschen und neue hinzufügen, damit eine Prüfung durch die
// Moderation (Spalte verified) bei den gebliebenen erhalten bleibt.
export async function setUserBadges(userId: number, badgeIds: number[]): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`DELETE FROM user_badges WHERE user_id = ${userId} AND badge_id <> ALL(${badgeIds}::int[])`;
    if (badgeIds.length > 0) {
      await tx`
        INSERT INTO user_badges (user_id, badge_id)
        SELECT ${userId}, id FROM badges WHERE id IN ${tx(badgeIds)}
        ON CONFLICT DO NOTHING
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
