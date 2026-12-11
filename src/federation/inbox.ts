// Handling activities that other servers send to our inboxes.
//
// The request signature has already been checked (routes.ts); "sender" is the
// verified remote actor. We understand only what this software needs:
//   Follow / Undo Follow   someone follows (or unfollows) an account or the instance
//   Accept / Reject        answer to our Follow (of an instance, or by an account here)
//   Create / Update / Announce / Delete   offers from connected instances or followed accounts
//   Create of a direct message            a message to an account here (messages.ts)
// Everything else is accepted and ignored.

import { sql } from '../db.ts';
import { type RemoteActor } from './actors.ts';
import { enqueue } from './delivery.ts';
import { fetchJson } from './http.ts';
import { activity } from './objects.ts';
import { deleteRemoteOffer, isConnected, saveRemoteOffer } from './remote-offers.ts';
import { ap } from './urls.ts';
import { isFollowedHere } from './follows.ts';
import { isDirectMessage, receiveMessage } from './messages.ts';

type Json = Record<string, unknown>;

// An object may be given as its id or embedded as a whole
function idOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return idOf((value as Json)['id']);
  return '';
}

function hostOf(uri: string): string {
  return URL.canParse(uri) ? new URL(uri).host : '';
}

// Local account behind an actor URL, or null for the instance actor
async function localTarget(uri: string): Promise<{ userId: number | null } | undefined> {
  if (uri === ap.instance) return { userId: null };
  const prefix = ap.user('');
  if (!uri.startsWith(prefix)) return undefined;
  const [user] = await sql<{ id: number }[]>`
    SELECT id FROM users WHERE username = ${uri.slice(prefix.length)} AND status = 'active'
  `;
  return user ? { userId: user.id } : undefined;
}

export async function handleActivity(incoming: Json, sender: RemoteActor): Promise<void> {
  // The signer must be the actor of the activity
  if (idOf(incoming['actor']) !== sender.uri) return;
  const object = incoming['object'];

  switch (incoming['type']) {
    case 'Follow': {
      const target = await localTarget(idOf(object));
      if (!target) return;
      await sql`
        INSERT INTO remote_followers (actor_id, user_id) VALUES (${sender.id}, ${target.userId})
        ON CONFLICT DO NOTHING
      `;
      // Followers are accepted automatically (all offers are public anyway)
      const accept = activity('Accept', idOf(object), { ...incoming, '@context': undefined });
      await enqueue(target.userId, accept, [sender.inbox]);
      return;
    }

    case 'Undo': {
      if (object && typeof object === 'object' && (object as Json)['type'] === 'Follow') {
        const target = await localTarget(idOf((object as Json)['object']));
        if (!target) return;
        await sql`
          DELETE FROM remote_followers
          WHERE actor_id = ${sender.id} AND user_id IS NOT DISTINCT FROM ${target.userId}
        `;
      }
      return;
    }

    case 'Accept': {
      const followId = idOf(object);
      const connection = await sql`
        UPDATE connections SET accepted = true WHERE actor_id = ${sender.id} AND follow_id = ${followId} RETURNING 1
      `;
      const follow = await sql`
        UPDATE remote_follows SET accepted = true WHERE actor_id = ${sender.id} AND follow_id = ${followId} RETURNING 1
      `;
      if (connection.length > 0 || follow.length > 0) await importOutbox(sender);
      return;
    }

    case 'Reject': {
      await sql`DELETE FROM connections WHERE actor_id = ${sender.id} AND follow_id = ${idOf(object)}`;
      await sql`DELETE FROM remote_follows WHERE actor_id = ${sender.id} AND follow_id = ${idOf(object)}`;
      return;
    }

    case 'Create':
    case 'Update':
    case 'Announce': {
      // Direct messages: only embedded and only from the sender's own server
      // (they are private, so we cannot fetch them)
      if (incoming['type'] === 'Create' && object && typeof object === 'object' && isDirectMessage(object as Json)) {
        if (hostOf(idOf(object)) === sender.domain) await receiveMessage(object as Json, sender);
        return;
      }
      if (!(await isConnected(sender.domain)) && !(await isFollowedHere(sender.id))) return;
      let note = object && typeof object === 'object' ? (object as Json) : null;
      // An embedded object is only trusted if it comes from the sender's server;
      // otherwise (or if only the id is given) we fetch it from its origin.
      if (!note || hostOf(idOf(note)) !== sender.domain) {
        const uri = idOf(object);
        if (hostOf(uri) !== sender.domain) return;
        note = await fetchJson(uri);
      }
      if (note) await saveRemoteOffer(note, sender.domain);
      return;
    }

    case 'Delete': {
      const uri = idOf(object);
      if (uri === sender.uri) {
        // The account was deleted on its server
        await sql`DELETE FROM remote_actors WHERE id = ${sender.id}`;
      } else {
        await deleteRemoteOffer(uri, sender.domain);
      }
      return;
    }
  }
}

// After an instance or account accepted our Follow: import its current
// offers from its outbox (our outboxes list them as Notes).
export async function importOutbox(instance: RemoteActor): Promise<void> {
  const actorDoc = await fetchJson(instance.uri);
  for (const note of actorDoc ? await fetchOutboxNotes(actorDoc) : []) await saveRemoteOffer(note, instance.domain);
}

// The Notes in an actor's outbox (first page, at most 500)
export async function fetchOutboxNotes(actorDoc: Json): Promise<Json[]> {
  let page = await fetchJson(idOf(actorDoc['outbox']));
  if (page && !Array.isArray(page['orderedItems']) && page['first']) {
    const first = page['first'];
    page = typeof first === 'string' ? await fetchJson(first) : (first as Json);
  }
  const items = Array.isArray(page?.['orderedItems']) ? (page!['orderedItems'] as unknown[]) : [];
  const notes: Json[] = [];
  for (const item of items.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const json = item as Json;
    const note = json['type'] === 'Note' ? json : (json['object'] as Json | undefined);
    if (note && typeof note === 'object') notes.push(note);
  }
  return notes;
}
