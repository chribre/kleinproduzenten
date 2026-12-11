// Badges and seals (see migrations/001_schema.sql).
// Admins maintain the list; providers pick badges for their account (not per offer).

import { sql } from '../db.ts';

export type Badge = { id: number; name: string; description: string; image_path: string | null; filter_group: string; url: string; needs_check: boolean };

// A badge as attached to profiles and offers: name, optional image, and
// whether moderation verified it (only possible for profile badges)
export type BadgeLabel = { id: number; name: string; image: string | null; verified: boolean };

// A chosen badge may be shown: it needs no check, or moderation verified it.
// For queries that have "badges" and "user_badges".
export const badgeIsShown = sql`(user_badges.verified OR NOT badges.needs_check)`;

// Shown badges of a user as a JSON list [{ name, image, verified }],
// for SELECT queries that include "users"
export const userBadgesJson = sql`(
  SELECT COALESCE(json_agg(json_build_object('id', badges.id, 'name', badges.name, 'image', badges.image_path, 'verified', user_badges.verified) ORDER BY badges.name), '[]')
  FROM user_badges JOIN badges ON badges.id = user_badges.badge_id WHERE user_badges.user_id = users.id AND ${badgeIsShown}
)`;
export async function listBadges(): Promise<Badge[]> {
  return sql<Badge[]>`SELECT id, name, description, image_path, filter_group, url, needs_check FROM badges ORDER BY name`;
}

// Names for the map filter (e.g. "Bio", "Naturnaher Garten"), each once
export async function listFilterGroups(): Promise<string[]> {
  const rows = await sql<{ filter_group: string }[]>`
    SELECT DISTINCT filter_group FROM badges WHERE filter_group <> '' ORDER BY filter_group
  `;
  return rows.map((row) => row.filter_group);
}

export async function createBadge(name: string, description: string, imagePath: string | null, filterGroup: string, url = '', needsCheck = true): Promise<void> {
  await sql`
    INSERT INTO badges (name, description, image_path, filter_group, url, needs_check)
    VALUES (${name}, ${description}, ${imagePath}, ${filterGroup}, ${url}, ${needsCheck})
    ON CONFLICT (name) DO NOTHING
  `;
}

// Changes name, description, filter group, check rule and (if given) the image.
// Returns the old image when it was replaced or removed, so the file can be deleted.
export async function updateBadge(
  badgeId: number,
  changes: { name: string; description: string; filterGroup: string; url: string; needsCheck: boolean; imagePath: string | null; keepImage: boolean },
): Promise<string | null> {
  const [old] = await sql<{ image_path: string | null }[]>`SELECT image_path FROM badges WHERE id = ${badgeId}`;
  if (!old) return null;
  const imagePath = changes.keepImage ? old.image_path : changes.imagePath;
  await sql`
    UPDATE badges SET name = ${changes.name}, description = ${changes.description},
      filter_group = ${changes.filterGroup}, url = ${changes.url}, needs_check = ${changes.needsCheck}, image_path = ${imagePath}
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

// Selected badges from a form (field "badge", may repeat)
export function badgeIdsFrom(value: unknown): number[] {
  const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return list.map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

// Link to an official page: https:// is added when missing; anything that is
// not a web address becomes '' (no link)
export function cleanUrl(text: string): string {
  let url = text.trim().slice(0, 200);
  if (url === '') return '';
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return URL.canParse(url) ? url : '';
}
