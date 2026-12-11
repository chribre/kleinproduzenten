// Accounts of this instance following people on other servers,
// e.g. "@gartenhof@ernte.dorf-b.de".
//
// The offers of followed remote accounts appear on the follower's dashboard
// and, for them only, on the map. Only accounts on other Kleinproduzenten
// instances can be followed: posts from Mastodon and others have no place
// and would never appear. The admins' rule (block- or allowlist,
// see http.ts) applies here too.

import { sql } from '../db.ts';
import { getSettings } from '../admin/repository.ts';
import { getRemoteActor } from './actors.ts';
import { enqueue } from './delivery.ts';
import { isDomainAllowed, isKleinproduzentenServer, webfinger } from './http.ts';
import { activity } from './objects.ts';
import { ap, localHost } from './urls.ts';

// Returns an error message, or null on success
export async function followRemote(user: { id: number; username: string }, input: string): Promise<string | null> {
  const handle = input.trim().replace(/^@/, '');
  const [name, host] = handle.split('@');
  if (!name || !host) return 'Bitte so angeben: @name@instanz.de';
  if (host.toLowerCase() === localHost) return 'Das ist ein Konto dieser Instanz: Folge ihm über seine Anbieterseite.';
  if ((await getSettings()).is_private) return 'Diese Instanz ist privat und tauscht nichts mit anderen Servern aus.';
  if (!(await isDomainAllowed(host))) return `Mit ${host} tauscht diese Instanz nichts aus (Instanz-Einstellungen).`;

  const uri = await webfinger(handle);
  const actor = uri ? await getRemoteActor(uri, { refresh: true }) : null;
  if (!actor) return `@${handle} wurde nicht gefunden.`;
  if (!(await isKleinproduzentenServer(new URL(actor.uri).origin))) {
    return `${host} ist keine Kleinproduzenten-Instanz. Folgen geht nur dort, denn nur deren Angebote erscheinen hier.`;
  }

  const follow = activity('Follow', ap.user(user.username), actor.uri, { to: [actor.uri] });
  await sql`
    INSERT INTO remote_follows (user_id, actor_id, follow_id) VALUES (${user.id}, ${actor.id}, ${follow['id'] as string})
    ON CONFLICT (user_id, actor_id) DO UPDATE SET follow_id = EXCLUDED.follow_id, accepted = false
  `;
  await enqueue(user.id, follow, [actor.inbox]);
  return null;
}

export async function unfollowRemote(user: { id: number; username: string }, actorId: number): Promise<void> {
  const [row] = await sql<{ uri: string; inbox: string; follow_id: string }[]>`
    SELECT remote_actors.uri, remote_actors.inbox, remote_follows.follow_id
    FROM remote_follows JOIN remote_actors ON remote_actors.id = remote_follows.actor_id
    WHERE remote_follows.user_id = ${user.id} AND remote_follows.actor_id = ${actorId}
  `;
  if (!row) return;
  const me = ap.user(user.username);
  await enqueue(user.id, activity('Undo', me, { id: row.follow_id, type: 'Follow', actor: me, object: row.uri }), [row.inbox]);
  await sql`DELETE FROM remote_follows WHERE user_id = ${user.id} AND actor_id = ${actorId}`;
}

export type RemoteFollow = { actor_id: number; name: string; handle: string; url: string; accepted: boolean };

export async function listRemoteFollows(userId: number): Promise<RemoteFollow[]> {
  return sql<RemoteFollow[]>`
    SELECT remote_actors.id AS actor_id, remote_actors.name, remote_actors.url, remote_follows.accepted,
           remote_actors.username || '@' || remote_actors.domain AS handle
    FROM remote_follows JOIN remote_actors ON remote_actors.id = remote_follows.actor_id
    WHERE remote_follows.user_id = ${userId}
    ORDER BY remote_actors.name
  `;
}

// Is this remote actor followed (and accepted) by someone here?
export async function isFollowedHere(actorId: number): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM remote_follows WHERE actor_id = ${actorId} AND accepted`;
  return rows.length > 0;
}
