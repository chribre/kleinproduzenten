// Database access for messages.
//
// Every function that reads or writes a conversation also checks that the
// signed-in person takes part in it. Other people's conversations are never visible.
//
// One side of a conversation may be a person on another server
// (remote_actor_id, see migrations/010_foederation.sql). Their messages
// have no sender_id; sending and receiving is in src/federation/messages.ts.

import { sql } from '../db.ts';

export const MAX_MESSAGE_LENGTH = 2000;

export type ConversationSummary = {
  id: number;
  offer_id: number | null;
  offer_title: string;
  is_general: boolean; // true = message from the provider page, not about an offer
  other_name: string; // the other person
  i_am_provider: boolean;
  last_body: string;
  last_at: Date;
  unread: number;
};

export type Message = {
  id: number;
  sender_id: number | null; // null = the person on another server
  sender_name: string;
  body: string;
  created_at: Date;
};

export type Conversation = {
  id: number;
  offer_id: number | null;
  offer_title: string;
  is_general: boolean;
  provider_username: string | null; // null if the provider is on another server
  other_name: string;
  other_username: string | null; // null if the other person is on another server
  other_handle: string | null; // e.g. "gartenhof@ernte.dorf-b.de" for people on another server
  other_url: string | null; // their page on the other server
  remote_offer_url: string | null; // the offer on the other server
};

// Name of the other person: a local account or someone on another server
const otherName = sql`COALESCE(other.display_name, NULLIF(remote.name, ''), remote.username)`;

// Request about an offer: continue the existing conversation or start a new one.
// Returns the conversation id.
export async function startOrContinue(options: {
  offerId: number;
  offerTitle: string;
  providerId: number;
  requesterId: number;
  body: string;
}): Promise<number> {
  return sql.begin(async (tx) => {
    // ON CONFLICT: if the conversation exists, only updated_at changes.
    const [conversation] = await tx<{ id: number }[]>`
      INSERT INTO conversations (offer_id, offer_title, provider_id, requester_id)
      VALUES (${options.offerId}, ${options.offerTitle}, ${options.providerId}, ${options.requesterId})
      ON CONFLICT (offer_id, requester_id) DO UPDATE SET updated_at = now()
      RETURNING id
    `;
    await tx`
      INSERT INTO messages (conversation_id, sender_id, body)
      VALUES (${conversation!.id}, ${options.requesterId}, ${options.body})
    `;
    return conversation!.id;
  });
}

// General message from the provider page, not about an offer.
// There is exactly one such conversation per pair (provider, writer);
// the index conversations_general_idx ensures that (migrations/001_schema.sql).
export async function startOrContinueGeneral(options: {
  providerId: number;
  requesterId: number;
  body: string;
}): Promise<number> {
  return sql.begin(async (tx) => {
    const [conversation] = await tx<{ id: number }[]>`
      INSERT INTO conversations (offer_id, offer_title, is_general, provider_id, requester_id)
      VALUES (NULL, '', true, ${options.providerId}, ${options.requesterId})
      ON CONFLICT (provider_id, requester_id) WHERE is_general DO UPDATE SET updated_at = now()
      RETURNING id
    `;
    await tx`
      INSERT INTO messages (conversation_id, sender_id, body)
      VALUES (${conversation!.id}, ${options.requesterId}, ${options.body})
    `;
    return conversation!.id;
  });
}

// Request about an offer on another server (remoteOffer: row of remote_offers).
// Returns the ids of the conversation and the new message.
export async function startOrContinueRemote(options: {
  remoteOffer: { ap_id: string; title: string; actor_id: number };
  requesterId: number;
  body: string;
}): Promise<{ conversationId: number; messageId: number }> {
  return sql.begin(async (tx) => {
    const [conversation] = await tx<{ id: number }[]>`
      INSERT INTO conversations (offer_title, requester_id, remote_actor_id, remote_offer_ap_id)
      VALUES (${options.remoteOffer.title}, ${options.requesterId}, ${options.remoteOffer.actor_id}, ${options.remoteOffer.ap_id})
      ON CONFLICT (remote_offer_ap_id, requester_id) WHERE remote_offer_ap_id IS NOT NULL DO UPDATE SET updated_at = now()
      RETURNING id
    `;
    const [message] = await tx<{ id: number }[]>`
      INSERT INTO messages (conversation_id, sender_id, body)
      VALUES (${conversation!.id}, ${options.requesterId}, ${options.body})
      RETURNING id
    `;
    return { conversationId: conversation!.id, messageId: message!.id };
  });
}

// The person's conversation about an offer on another server, if any
export async function findRemoteConversation(remoteOfferApId: string, requesterId: number): Promise<number | undefined> {
  const [row] = await sql<{ id: number }[]>`
    SELECT id FROM conversations WHERE remote_offer_ap_id = ${remoteOfferApId} AND requester_id = ${requesterId}
  `;
  return row?.id;
}

// Reply in an existing conversation. Returns the new message id, or null
// if the person does not take part.
export async function reply(conversationId: number, senderId: number, body: string): Promise<number | null> {
  return sql.begin(async (tx) => {
    const updated = await tx`
      UPDATE conversations SET updated_at = now()
      WHERE id = ${conversationId} AND (provider_id = ${senderId} OR requester_id = ${senderId})
    `;
    if (updated.count === 0) return null;
    const [message] = await tx<{ id: number }[]>`
      INSERT INTO messages (conversation_id, sender_id, body) VALUES (${conversationId}, ${senderId}, ${body})
      RETURNING id
    `;
    return message!.id;
  });
}

// Inbox: all conversations of a person, newest first
export async function listConversations(userId: number): Promise<ConversationSummary[]> {
  return sql<ConversationSummary[]>`
    SELECT c.id, c.offer_id, c.offer_title, c.is_general,
           ${otherName} AS other_name,
           (c.provider_id IS NOT DISTINCT FROM ${userId}) AS i_am_provider,
           last.body AS last_body, last.created_at AS last_at,
           (SELECT count(*)::int FROM messages m
             WHERE m.conversation_id = c.id AND m.sender_id IS DISTINCT FROM ${userId} AND m.read_at IS NULL) AS unread
    FROM conversations c
    LEFT JOIN users other ON other.id = CASE WHEN c.provider_id = ${userId} THEN c.requester_id ELSE c.provider_id END
    LEFT JOIN remote_actors remote ON remote.id = c.remote_actor_id
    -- the latest message of each conversation
    JOIN LATERAL (
      SELECT body, created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1
    ) last ON true
    WHERE c.provider_id = ${userId} OR c.requester_id = ${userId}
    ORDER BY c.updated_at DESC
  `;
}

export async function getConversation(conversationId: number, userId: number): Promise<Conversation | undefined> {
  const rows = await sql<Conversation[]>`
    SELECT c.id, c.offer_id, c.offer_title, c.is_general,
           provider.username AS provider_username,
           ${otherName} AS other_name, other.username AS other_username,
           remote.username || '@' || remote.domain AS other_handle, NULLIF(remote.url, '') AS other_url,
           remote_offers.url AS remote_offer_url
    FROM conversations c
    LEFT JOIN users provider ON provider.id = c.provider_id
    LEFT JOIN users other ON other.id = CASE WHEN c.provider_id = ${userId} THEN c.requester_id ELSE c.provider_id END
    LEFT JOIN remote_actors remote ON remote.id = c.remote_actor_id
    LEFT JOIN remote_offers ON remote_offers.ap_id = c.remote_offer_ap_id
    WHERE c.id = ${conversationId} AND (c.provider_id = ${userId} OR c.requester_id = ${userId})
  `;
  return rows[0];
}

export async function getMessages(conversationId: number): Promise<Message[]> {
  return sql<Message[]>`
    SELECT m.id, m.sender_id, COALESCE(u.display_name, NULLIF(remote.name, ''), remote.username) AS sender_name,
           m.body, m.created_at
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    LEFT JOIN users u ON u.id = m.sender_id
    LEFT JOIN remote_actors remote ON remote.id = c.remote_actor_id
    WHERE m.conversation_id = ${conversationId}
    ORDER BY m.created_at
  `;
}

// Mark all messages of the other person in this conversation as read
export async function markRead(conversationId: number, userId: number): Promise<void> {
  await sql`
    UPDATE messages SET read_at = now()
    WHERE conversation_id = ${conversationId} AND sender_id IS DISTINCT FROM ${userId} AND read_at IS NULL
  `;
}

// For the unread count next to "Nachrichten" in the header
export async function countUnread(userId: number): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE (c.provider_id = ${userId} OR c.requester_id = ${userId})
      AND m.sender_id IS DISTINCT FROM ${userId} AND m.read_at IS NULL
  `;
  return row!.count;
}
