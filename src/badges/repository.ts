// Badges and seals (see migrations/001_schema.sql).
// Admins maintain the list; providers pick badges for their profile and offers.

import { sql } from '../db.ts';

export type Badge = { id: number; name: string; description: string; image_path: string | null; filter_group: string };

// A badge as attached to profiles and offers: name, optional image, and
// whether moderation verified it (only possible for profile badges)
export type BadgeLabel = { name: string; image: string | null; verified: boolean };

// Badges of a user or an offer as a JSON list [{ name, image, verified }],
// for SELECT queries that include "users" or "offers"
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

// Names for the map filter (e.g. "Bio", "Naturnaher Garten"), each once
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

// Changes name, description, filter group and (if given) the image.
// Returns the old image when it was replaced or removed, so the file can be deleted.
export async function updateBadge(
  badgeId: number,
  changes: { name: string; description: string; filterGroup: string; imagePath: string | null; keepImage: boolean },
): Promise<string | null> {
  const [old] = await sql<{ image_path: string | null }[]>`SELECT image_path FROM badges WHERE id = ${badgeId}`;
  if (!old) return null;
  const imagePath = changes.keepImage ? old.image_path : changes.imagePath;
  await sql`
    UPDATE badges SET name = ${changes.name}, description = ${changes.description},
      filter_group = ${changes.filterGroup}, image_path = ${imagePath}
    WHERE id = ${badgeId}
  `;
  return old.image_path !== imagePath ? old.image_path : null;
}

// Also removes the badge from all profiles and offers (ON DELETE CASCADE).
// Returns the image, so the file can be deleted.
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

// Save a selection. Unknown ids are ignored (they are not in badges).
// Only deselected badges are deleted and new ones added, so a verification
// by moderation (column verified) survives for the ones that stay.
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

// Selected badges from a form (field "badge", may repeat)
export function badgeIdsFrom(value: unknown): number[] {
  const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return list.map(Number).filter((n) => Number.isInteger(n) && n > 0);
}
