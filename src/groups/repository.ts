// Groups: database access (see migrations/002_gruppen.sql).
//
// A group has a founder (owner) and members. The founder invites people by
// username; they accept on their dashboard. Members see each other's
// group-only offers and the group's requests ("Gesuche").

import { sql } from '../db.ts';
import { userBadgesJson, type BadgeLabel } from '../badges/repository.ts';

export type Group = { id: number; name: string; description: string; owner_id: number; owner_name: string };
export type MyGroup = Group & { accepted: boolean; members: number };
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
    SELECT groups.id, groups.name, groups.description, groups.owner_id, users.display_name AS owner_name
    FROM groups JOIN users ON users.id = groups.owner_id
    WHERE groups.id = ${groupId}
  `;
  return group;
}

// Groups of a person, including open invitations (accepted = false)
export async function listMyGroups(userId: number): Promise<MyGroup[]> {
  return sql<MyGroup[]>`
    SELECT groups.id, groups.name, groups.description, groups.owner_id, owner.display_name AS owner_name,
           me.accepted,
           (SELECT count(*)::int FROM group_members m WHERE m.group_id = groups.id AND m.accepted) AS members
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
// Returns the images of those offers, so the files can be deleted.
export async function deleteGroup(groupId: number): Promise<string[]> {
  return sql.begin(async (tx) => {
    const images = await tx<{ image_path: string | null }[]>`
      DELETE FROM offers WHERE group_id = ${groupId} RETURNING image_path
    `;
    await tx`DELETE FROM groups WHERE id = ${groupId}`;
    return images.flatMap((row) => (row.image_path ? [row.image_path] : []));
  });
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

// Up to two of the selected groups, each with its newest request (if any).
// Groups with the newest requests come first. The map shows one green box per group.
export type GroupNews = { group_id: number; group_name: string; display_name: string | null; body: string | null; created_at: Date | null };
export async function latestPosts(groupIds: number[]): Promise<GroupNews[]> {
  return sql<GroupNews[]>`
    SELECT groups.id AS group_id, groups.name AS group_name, post.display_name, post.body, post.created_at
    FROM groups
    LEFT JOIN LATERAL (
      SELECT users.display_name, group_posts.body, group_posts.created_at
      FROM group_posts JOIN users ON users.id = group_posts.user_id
      WHERE group_posts.group_id = groups.id AND group_posts.ends_at > now()
      ORDER BY group_posts.created_at DESC
      LIMIT 1
    ) AS post ON true
    WHERE groups.id IN ${sql(groupIds)}
    ORDER BY post.created_at DESC NULLS LAST, groups.name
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
