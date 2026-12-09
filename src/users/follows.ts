// Anbietern folgen: Datenbankzugriffe.
//
// Vorerst nur innerhalb dieser Instanz. Mit der Föderation (Meilenstein 3)
// wird daraus eine ActivityPub-"Follow"-Aktivität, sodass man auch Anbietern
// auf anderen Instanzen (oder von Mastodon aus) folgen kann.

import { sql } from '../db.ts';
import { offerColumns, type Offer } from '../offers/repository.ts';

export async function follow(followerId: number, followeeId: number): Promise<void> {
  if (followerId === followeeId) return; // sich selbst folgen geht nicht
  // ON CONFLICT DO NOTHING: Wer schon folgt, folgt einfach weiter
  await sql`
    INSERT INTO follows (follower_id, followee_id) VALUES (${followerId}, ${followeeId})
    ON CONFLICT DO NOTHING
  `;
}

export async function unfollow(followerId: number, followeeId: number): Promise<void> {
  await sql`DELETE FROM follows WHERE follower_id = ${followerId} AND followee_id = ${followeeId}`;
}

export async function isFollowing(followerId: number, followeeId: number): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM follows WHERE follower_id = ${followerId} AND followee_id = ${followeeId}`;
  return rows.length > 0;
}

export type FollowedProvider = { username: string; display_name: string; avatar_path: string | null };

// Wem folgt diese Person? (alphabetisch)
export async function listFollowed(userId: number): Promise<FollowedProvider[]> {
  return sql<FollowedProvider[]>`
    SELECT users.username, users.display_name, users.avatar_path
    FROM follows JOIN users ON users.id = follows.followee_id
    WHERE follows.follower_id = ${userId}
    ORDER BY users.display_name
  `;
}

// Aktive Angebote aller Anbieter, denen diese Person folgt, neueste zuerst
export async function findOffersOfFollowed(userId: number): Promise<Offer[]> {
  return sql<Offer[]>`
    SELECT ${offerColumns}
    FROM offers
    JOIN users ON users.id = offers.user_id
    JOIN follows ON follows.followee_id = offers.user_id AND follows.follower_id = ${userId}
    WHERE offers.status = 'active' AND NOT offers.hidden AND users.status = 'active' AND offers.starts_at <= now() AND offers.ends_at > now()
      AND in_saison(offers.season_start, offers.season_end)
    ORDER BY offers.created_at DESC
    LIMIT 500
  `;
}
