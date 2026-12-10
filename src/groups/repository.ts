// Groups: database access (see migrations/002_gruppen.sql).
//
// A group has a founder (owner) and members. The founder invites people by
// username; they accept on their dashboard. Members see each other's
// group-only offers and the group's requests ("Gesuche").

import { sql } from '../db.ts';
import { userBadgesJson, type BadgeLabel } from '../badges/repository.ts';

export type Group = { id: number; name: string; description: string; owner_id: number; owner_name: string; image_path: string | null };
// offers: active offers of the members the group can see (public and group-only)
export type MyGroup = Group & { accepted: boolean; members: number; offers: number };
export type Member = {
  user_id: number; username: string; display_name: string; accepted: boolean;
  avatar_path: string | null; place_name: string; badges: BadgeLabel[];
};
export type GroupPost = { id: number; group_id: number; user_id: number; username: string; display_name: string; body: string; created_at: Date };

// SQL condition: may this viewer see the offer? Used by every query that
// lists offers for people. Group-only offers are visible to accepted members
// (the author is one: leaving a group deletes one's offers there).
export function offerVisibleTo(viewerId: number | null) {
  return sql`(
    offers.group_id IS NULL
    OR offers.group_id IN (SELECT group_id FROM group_members WHERE user_id = ${viewerId ?? -1} AND accepted)
  )`;
}

// The same check for a single offer already loaded
export async function canSeeOffer(offer: { group_id: number | null }, viewerId: number | null): Promise<boolean> {
  if (offer.group_id === null) return true;
  return viewerId !== null && isMember(offer.group_id, viewerId);
}

export async function createGroup(ownerId: number, name: string, description: string): Promise<number> {
  return sql.begin(async (tx) => {
    const [row] = await tx<{ id: number }[]>`
      INSERT INTO groups (name, description, owner_id) VALUES (${name}, ${description}, ${ownerId}) RETURNING id
    `;
    await tx`INSERT INTO group_members (group_id, user_id, accepted) VALUES (${row!.id}, ${ownerId}, true)`;
    return row!.id;
  });
}

export async function getGroup(groupId: number): Promise<Group | undefined> {
  const [group] = await sql<Group[]>`
    SELECT groups.id, groups.name, groups.description, groups.owner_id, users.display_name AS owner_name, groups.image_path
    FROM groups JOIN users ON users.id = groups.owner_id
    WHERE groups.id = ${groupId}
  `;
  return group;
}

// Groups of a person, including open invitations (accepted = false)
export async function listMyGroups(userId: number): Promise<MyGroup[]> {
  return sql<MyGroup[]>`
    SELECT groups.id, groups.name, groups.description, groups.owner_id, owner.display_name AS owner_name,
           groups.image_path, me.accepted,
           (SELECT count(*)::int FROM group_members m WHERE m.group_id = groups.id AND m.accepted) AS members,
           (SELECT count(*)::int FROM offers
              JOIN group_members m ON m.user_id = offers.user_id AND m.group_id = groups.id AND m.accepted
              JOIN users author ON author.id = offers.user_id
            WHERE (offers.group_id IS NULL OR offers.group_id = groups.id)
              AND offers.status = 'active' AND offers.starts_at <= now() AND offers.ends_at > now()
              AND in_saison(offers.season_start, offers.season_end)
              AND NOT offers.hidden AND author.status = 'active') AS offers
    FROM group_members me
    JOIN groups ON groups.id = me.group_id
    JOIN users owner ON owner.id = groups.owner_id
    WHERE me.user_id = ${userId}
    ORDER BY me.accepted, groups.name
  `;
}

export async function isMember(groupId: number, userId: number): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId} AND accepted`;
  return rows.length > 0;
}

export async function listMembers(groupId: number): Promise<Member[]> {
  return sql<Member[]>`
    SELECT users.id AS user_id, users.username, users.display_name, group_members.accepted,
           users.avatar_path, users.place_name, ${userBadgesJson} AS badges
    FROM group_members JOIN users ON users.id = group_members.user_id
    WHERE group_members.group_id = ${groupId}
    ORDER BY group_members.accepted DESC, users.display_name
  `;
}

// Invite by username ("@name" or "name"). Returns an error message or null.
export async function invite(groupId: number, input: string): Promise<string | null> {
  const username = input.trim().replace(/^@/, '').toLowerCase();
  const [user] = await sql<{ id: number }[]>`SELECT id FROM users WHERE username = ${username} AND status = 'active'`;
  if (!user) return `Niemanden mit dem Benutzernamen „${username}“ gefunden.`;
  await sql`INSERT INTO group_members (group_id, user_id) VALUES (${groupId}, ${user.id}) ON CONFLICT DO NOTHING`;
  return null;
}

export async function acceptInvite(groupId: number, userId: number): Promise<void> {
  await sql`UPDATE group_members SET accepted = true WHERE group_id = ${groupId} AND user_id = ${userId}`;
}

// Decline an invitation, leave the group, or (by the founder) remove someone.
// The founder cannot be removed; they delete the group instead.
// The person's offers for this group are deleted, so that they never
// become public by accident. Returns their images, for deleting the files.
export async function removeMember(groupId: number, userId: number): Promise<string[]> {
  return sql.begin(async (tx) => {
    const removed = await tx`
      DELETE FROM group_members
      WHERE group_id = ${groupId} AND user_id = ${userId}
        AND user_id <> (SELECT owner_id FROM groups WHERE id = ${groupId})
      RETURNING 1
    `;
    if (removed.length === 0) return [];
    const images = await tx<{ image_path: string | null }[]>`
      DELETE FROM offers WHERE group_id = ${groupId} AND user_id = ${userId} RETURNING image_path
    `;
    return images.flatMap((row) => (row.image_path ? [row.image_path] : []));
  });
}

// Deletes the group, its requests and its group-only offers.
// Returns the images of those offers and the group picture, so the files can be deleted.
export async function deleteGroup(groupId: number): Promise<string[]> {
  return sql.begin(async (tx) => {
    const images = await tx<{ image_path: string | null }[]>`
      DELETE FROM offers WHERE group_id = ${groupId} RETURNING image_path
    `;
    const groups = await tx<{ image_path: string | null }[]>`DELETE FROM groups WHERE id = ${groupId} RETURNING image_path`;
    return [...images, ...groups].flatMap((row) => (row.image_path ? [row.image_path] : []));
  });
}

// New group picture (or null to remove it). Returns the old one, for deleting the file.
export async function setGroupImage(groupId: number, path: string | null): Promise<string | null> {
  const [old] = await sql<{ image_path: string | null }[]>`SELECT image_path FROM groups WHERE id = ${groupId}`;
  await sql`UPDATE groups SET image_path = ${path} WHERE id = ${groupId}`;
  return old?.image_path ?? null;
}

// ---------- Requests ("Gesuche") ----------

export async function listPosts(groupId: number): Promise<GroupPost[]> {
  return sql<GroupPost[]>`
    SELECT group_posts.id, group_posts.group_id, group_posts.user_id, users.username, users.display_name, group_posts.body, group_posts.created_at
    FROM group_posts JOIN users ON users.id = group_posts.user_id
    WHERE group_posts.group_id = ${groupId} AND group_posts.ends_at > now()
    ORDER BY group_posts.created_at DESC
    LIMIT 50
  `;
}

// Up to two of the selected groups for the green boxes above the map list,
// each with the number of offers its members added in the last 14 days
// (public and group-only, still active). Groups with the most new offers first.
export type GroupNews = { group_id: number; group_name: string; new_offers: number };
export async function groupNews(groupIds: number[]): Promise<GroupNews[]> {
  return sql<GroupNews[]>`
    SELECT groups.id AS group_id, groups.name AS group_name,
      (SELECT count(*)::int FROM offers
         JOIN group_members m ON m.user_id = offers.user_id AND m.group_id = groups.id AND m.accepted
         JOIN users author ON author.id = offers.user_id
       WHERE (offers.group_id IS NULL OR offers.group_id = groups.id)
         AND offers.created_at > now() - interval '14 days'
         AND offers.status = 'active' AND offers.starts_at <= now() AND offers.ends_at > now()
         AND NOT offers.hidden AND author.status = 'active') AS new_offers
    FROM groups
    WHERE groups.id IN ${sql(groupIds)}
    ORDER BY new_offers DESC, groups.name
    LIMIT 2
  `;
}

export const MAX_POST_LENGTH = 160;

// One request per member and group within 24 hours. Returns an error message or null.
export async function createPost(groupId: number, userId: number, body: string): Promise<string | null> {
  const recent = await sql`
    SELECT 1 FROM group_posts WHERE group_id = ${groupId} AND user_id = ${userId} AND created_at > now() - interval '1 day'
  `;
  if (recent.length > 0) return 'Du kannst in dieser Gruppe ein Gesuch pro Tag schreiben.';
  await sql`INSERT INTO group_posts (group_id, user_id, body) VALUES (${groupId}, ${userId}, ${body})`;
  return null;
}

// Authors delete their own requests; the founder may delete any in the group
export async function deletePost(postId: number, userId: number): Promise<void> {
  await sql`
    DELETE FROM group_posts
    WHERE id = ${postId}
      AND (user_id = ${userId} OR group_id IN (SELECT id FROM groups WHERE owner_id = ${userId}))
  `;
}
