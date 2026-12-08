// Datenbankzugriffe für Nachrichten.
//
// Jede Funktion, die ein Gespräch liest oder beschreibt, prüft mit, dass die
// angemeldete Person daran beteiligt ist. Fremde Gespräche sind nie sichtbar.

import { sql } from '../db.ts';

export const MAX_MESSAGE_LENGTH = 2000;

export type ConversationSummary = {
  id: number;
  offer_id: number | null;
  offer_title: string;
  is_general: boolean; // true = Nachricht über die Anbieterseite, ohne Angebot
  other_name: string; // die jeweils andere Person
  other_username: string;
  i_am_provider: boolean;
  last_body: string;
  last_at: Date;
  unread: number;
};

export type Message = {
  id: number;
  sender_id: number;
  sender_name: string;
  body: string;
  created_at: Date;
};

export type Conversation = {
  id: number;
  offer_id: number | null;
  offer_title: string;
  is_general: boolean;
  provider_id: number;
  requester_id: number;
  provider_username: string;
  other_name: string;
  other_username: string;
};

// Anfrage zu einem Angebot: vorhandenes Gespräch weiterführen oder neues anlegen.
// Gibt die Nummer des Gesprächs zurück.
export async function startOrContinue(options: {
  offerId: number;
  offerTitle: string;
  providerId: number;
  requesterId: number;
  body: string;
}): Promise<number> {
  return sql.begin(async (tx) => {
    // ON CONFLICT: Gibt es das Gespräch schon, wird nur updated_at aktualisiert.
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

// Allgemeine Nachricht über die Anbieterseite, ohne Bezug auf ein Angebot.
// Pro Paar (Anbieter, schreibende Person) gibt es genau ein solches Gespräch;
// das stellt der Index conversations_general_idx sicher (Migration 005).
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

// Antwort in einem bestehenden Gespräch. Gibt false zurück, wenn die Person nicht beteiligt ist.
export async function reply(conversationId: number, senderId: number, body: string): Promise<boolean> {
  return sql.begin(async (tx) => {
    const updated = await tx`
      UPDATE conversations SET updated_at = now()
      WHERE id = ${conversationId} AND (provider_id = ${senderId} OR requester_id = ${senderId})
    `;
    if (updated.count === 0) return false;
    await tx`INSERT INTO messages (conversation_id, sender_id, body) VALUES (${conversationId}, ${senderId}, ${body})`;
    return true;
  });
}

// Postfach: alle Gespräche einer Person, neueste zuerst
export async function listConversations(userId: number): Promise<ConversationSummary[]> {
  return sql<ConversationSummary[]>`
    SELECT c.id, c.offer_id, c.offer_title, c.is_general,
           other.display_name AS other_name, other.username AS other_username,
           (c.provider_id = ${userId}) AS i_am_provider,
           last.body AS last_body, last.created_at AS last_at,
           (SELECT count(*)::int FROM messages m
             WHERE m.conversation_id = c.id AND m.sender_id <> ${userId} AND m.read_at IS NULL) AS unread
    FROM conversations c
    JOIN users other ON other.id = CASE WHEN c.provider_id = ${userId} THEN c.requester_id ELSE c.provider_id END
    -- die jeweils letzte Nachricht des Gesprächs
    JOIN LATERAL (
      SELECT body, created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1
    ) last ON true
    WHERE c.provider_id = ${userId} OR c.requester_id = ${userId}
    ORDER BY c.updated_at DESC
  `;
}

export async function getConversation(conversationId: number, userId: number): Promise<Conversation | undefined> {
  const rows = await sql<Conversation[]>`
    SELECT c.id, c.offer_id, c.offer_title, c.is_general, c.provider_id, c.requester_id,
           provider.username AS provider_username,
           other.display_name AS other_name, other.username AS other_username
    FROM conversations c
    JOIN users provider ON provider.id = c.provider_id
    JOIN users other ON other.id = CASE WHEN c.provider_id = ${userId} THEN c.requester_id ELSE c.provider_id END
    WHERE c.id = ${conversationId} AND (c.provider_id = ${userId} OR c.requester_id = ${userId})
  `;
  return rows[0];
}

export async function getMessages(conversationId: number): Promise<Message[]> {
  return sql<Message[]>`
    SELECT m.id, m.sender_id, u.display_name AS sender_name, m.body, m.created_at
    FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE m.conversation_id = ${conversationId}
    ORDER BY m.created_at
  `;
}

// Alle Nachrichten der anderen Person in diesem Gespräch als gelesen markieren
export async function markRead(conversationId: number, userId: number): Promise<void> {
  await sql`
    UPDATE messages SET read_at = now()
    WHERE conversation_id = ${conversationId} AND sender_id <> ${userId} AND read_at IS NULL
  `;
}

// Für die Zahl neben „Nachrichten“ in der Kopfzeile
export async function countUnread(userId: number): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE (c.provider_id = ${userId} OR c.requester_id = ${userId})
      AND m.sender_id <> ${userId} AND m.read_at IS NULL
  `;
  return row!.count;
}
