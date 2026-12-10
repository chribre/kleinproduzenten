// Connecting this instance with other instances (instance settings).
//
// "Connecting" means: our instance actor follows the other instance's actor.
// Once the other side accepts, it sends us its offers (see inbox.ts), and
// they appear on our map. The other instance decides separately whether it
// wants our offers, by connecting back.

import { sql } from '../db.ts';
import { getRemoteActor } from './actors.ts';
import { enqueue } from './delivery.ts';
import { isDomainAllowed, webfinger } from './http.ts';
import { activity } from './objects.ts';
import { deleteRemoteOffersOf } from './remote-offers.ts';
import { ap, INSTANCE_USERNAME, localHost } from './urls.ts';

// Accepts "ernte.dorf-a.de", "https://ernte.dorf-a.de/" or "instanz@ernte.dorf-a.de"
export function domainFromInput(input: string): string {
  return input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^@?[^@]*@/, '');
}

// Returns an error message, or null on success
export async function connectInstance(input: string): Promise<string | null> {
  const domain = domainFromInput(input);
  if (!domain) return 'Bitte eine Domain angeben, z. B. ernte.dorf-a.de.';
  if (domain === localHost) return 'Das ist diese Instanz selbst.';
  if (!(await isDomainAllowed(domain))) return `${domain} ist gesperrt oder nicht in der Liste erlaubter Instanzen.`;

  const uri = await webfinger(`${INSTANCE_USERNAME}@${domain}`);
  const actor = uri ? await getRemoteActor(uri, { refresh: true }) : null;
  if (!actor || actor.domain !== domain) return `Unter ${domain} wurde keine Kleinproduzenten-Instanz gefunden.`;

  const follow = activity('Follow', ap.instance, actor.uri, { to: [actor.uri] });
  await sql`
    INSERT INTO connections (actor_id, follow_id) VALUES (${actor.id}, ${follow['id'] as string})
    ON CONFLICT (actor_id) DO UPDATE SET follow_id = EXCLUDED.follow_id, accepted = false
  `;
  await enqueue(null, follow, [actor.inbox]);
  return null;
}

export async function disconnectInstance(actorId: number): Promise<void> {
  const [row] = await sql<{ uri: string; inbox: string; domain: string; follow_id: string }[]>`
    SELECT remote_actors.uri, remote_actors.inbox, remote_actors.domain, connections.follow_id
    FROM connections JOIN remote_actors ON remote_actors.id = connections.actor_id
    WHERE connections.actor_id = ${actorId}
  `;
  if (!row) return;
  const undo = activity('Undo', ap.instance, { id: row.follow_id, type: 'Follow', actor: ap.instance, object: row.uri });
  await enqueue(null, undo, [row.inbox]);
  await sql`DELETE FROM connections WHERE actor_id = ${actorId}`;
  await deleteRemoteOffersOf(row.domain); // except those of accounts someone here follows
}

export type Connection = { actor_id: number; domain: string; name: string; accepted: boolean; offers: number };

export async function listConnections(): Promise<Connection[]> {
  return sql<Connection[]>`
    SELECT connections.actor_id, remote_actors.domain, remote_actors.name, connections.accepted,
      (SELECT count(*)::int FROM remote_offers WHERE remote_offers.domain = remote_actors.domain AND ends_at > now()) AS offers
    FROM connections JOIN remote_actors ON remote_actors.id = connections.actor_id
    ORDER BY remote_actors.domain
  `;
}

// Who follows the whole instance: domain and number of accounts there
export async function listInstanceFollowers(): Promise<{ domain: string; count: number }[]> {
  return sql<{ domain: string; count: number }[]>`
    SELECT remote_actors.domain, count(*)::int AS count
    FROM remote_followers JOIN remote_actors ON remote_actors.id = remote_followers.actor_id
    WHERE remote_followers.user_id IS NULL
    GROUP BY remote_actors.domain ORDER BY remote_actors.domain
  `;
}
