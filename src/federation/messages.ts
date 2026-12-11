// Messages with people on other servers, as ActivityPub direct messages.
//
// A message is a Note addressed only to the other person (no "Public"),
// the way Mastodon sends direct messages. "inReplyTo" ties it to the
// conversation: the first request about an offer points to the offer,
// later messages to the message before. Mastodon users can write to
// providers here too; their replies arrive the same way.

import { notifyLater } from '../messages/notify.ts';
import { sql } from '../db.ts';
import { MAX_MESSAGE_LENGTH } from '../messages/repository.ts';
import type { RemoteActor } from './actors.ts';
import { enqueue } from './delivery.ts';
import { activity, PUBLIC } from './objects.ts';
import { ap } from './urls.ts';

type Json = Record<string, unknown>;

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Plain text from the HTML of a post: line breaks kept, tags removed
export function htmlToText(content: string): string {
  return content
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function idOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return idOf((value as Json)['id']);
  return '';
}

function list(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).map(idOf).filter(Boolean);
}

// Sends a message written here, if the conversation is with someone on
// another server. Does nothing for conversations within this instance.
export async function deliverMessage(messageId: number): Promise<void> {
  const [row] = await sql<{
    body: string; created_at: Date; sender_id: number; username: string; conversation_id: number;
    remote_offer_ap_id: string | null; uri: string; inbox: string; remote_username: string; domain: string; url: string;
  }[]>`
    SELECT m.body, m.created_at, m.sender_id, u.username, m.conversation_id, c.remote_offer_ap_id,
           remote.uri, remote.inbox, remote.username AS remote_username, remote.domain, remote.url
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    JOIN users u ON u.id = m.sender_id
    JOIN remote_actors remote ON remote.id = c.remote_actor_id
    WHERE m.id = ${messageId}
  `;
  if (!row) return;

  // Reply to the message before; the first message of a request refers to the offer
  const [previous] = await sql<{ ap_id: string }[]>`
    SELECT ap_id FROM messages
    WHERE conversation_id = ${row.conversation_id} AND id < ${messageId} AND ap_id IS NOT NULL
    ORDER BY id DESC LIMIT 1
  `;
  const inReplyTo = previous?.ap_id ?? row.remote_offer_ap_id;

  const id = ap.message(messageId);
  await sql`UPDATE messages SET ap_id = ${id} WHERE id = ${messageId}`;

  const me = ap.user(row.username);
  const mention = `@${row.remote_username}@${row.domain}`;
  const paragraphs = row.body.split(/\n{2,}/).map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`);
  const note = {
    id,
    type: 'Note',
    attributedTo: me,
    to: [row.uri],
    cc: [],
    // Mastodon shows the content and needs the mention to deliver it as a direct message
    content: `<p><span class="h-card"><a href="${escapeHtml(row.url)}" class="u-url mention">${escapeHtml(mention)}</a></span></p>${paragraphs.join('')}`,
    // The plain text for Kleinproduzenten instances
    source: { content: row.body, mediaType: 'text/plain' },
    tag: [{ type: 'Mention', href: row.uri, name: mention }],
    ...(inReplyTo ? { inReplyTo } : {}),
    published: row.created_at.toISOString(),
  };
  await enqueue(row.sender_id, activity('Create', me, note, { to: [row.uri] }), [row.inbox]);
}

// Is this Note a direct message: addressed to an account here, not to the public?
export function isDirectMessage(note: Json): boolean {
  const audience = [...list(note['to']), ...list(note['cc'])];
  return note['type'] === 'Note'
    && audience.some((uri) => uri.startsWith(ap.user('')))
    && !audience.some((uri) => uri === PUBLIC || uri === 'as:Public' || uri === 'Public');
}

// A direct message from someone on another server. The note must come from
// the sender (checked in inbox.ts) and be addressed to an account here.
export async function receiveMessage(note: Json, sender: RemoteActor): Promise<void> {
  const apId = idOf(note);
  if (idOf(note['attributedTo']) !== sender.uri || !apId) return;

  // Which account here is it for?
  const prefix = ap.user('');
  const usernames = [...list(note['to']), ...list(note['cc'])]
    .filter((uri) => uri.startsWith(prefix))
    .map((uri) => uri.slice(prefix.length));
  if (usernames.length === 0) return;
  const [recipient] = await sql<{ id: number }[]>`
    SELECT id FROM users WHERE username IN ${sql(usernames)} AND status = 'active' ORDER BY id LIMIT 1
  `;
  if (!recipient) return;

  // Plain text: from Kleinproduzenten instances as "source", otherwise from the HTML
  const source = note['source'] as Json | undefined;
  const raw = source && source['mediaType'] === 'text/plain' && typeof source['content'] === 'string'
    ? source['content']
    : htmlToText(typeof note['content'] === 'string' ? note['content'] : '');
  const body = raw.trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!body) return;

  const conversationId = await findOrStartConversation(idOf(note['inReplyTo']), recipient.id, sender.id);
  const isNew = await sql.begin(async (tx) => {
    const inserted = await tx`
      INSERT INTO messages (conversation_id, sender_id, body, ap_id) VALUES (${conversationId}, NULL, ${body}, ${apId})
      ON CONFLICT (ap_id) DO NOTHING
    `;
    if (inserted.count > 0) await tx`UPDATE conversations SET updated_at = now() WHERE id = ${conversationId}`;
    return inserted.count > 0;
  });
  if (isNew) notifyLater(conversationId, null);
}

// The conversation a received message belongs to:
//   1. the one of the message it replies to,
//   2. a request about an offer here (it replies to the offer),
//   3. the latest conversation between both, or a new general one.
async function findOrStartConversation(inReplyTo: string, userId: number, actorId: number): Promise<number> {
  const [replied] = await sql<{ id: number }[]>`
    SELECT c.id FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE m.ap_id = ${inReplyTo} AND c.remote_actor_id = ${actorId}
      AND (c.provider_id = ${userId} OR c.requester_id = ${userId})
  `;
  if (replied) return replied.id;

  const offerPrefix = ap.page('/ap/angebote/');
  const offerId = inReplyTo.startsWith(offerPrefix) ? Number(inReplyTo.slice(offerPrefix.length)) : NaN;
  if (Number.isInteger(offerId) && offerId > 0) {
    const [offer] = await sql<{ title: string }[]>`SELECT title FROM offers WHERE id = ${offerId} AND user_id = ${userId}`;
    if (offer) {
      const [conversation] = await sql<{ id: number }[]>`
        INSERT INTO conversations (offer_id, offer_title, provider_id, remote_actor_id)
        VALUES (${offerId}, ${offer.title}, ${userId}, ${actorId})
        ON CONFLICT (offer_id, remote_actor_id) WHERE requester_id IS NULL AND NOT is_general DO UPDATE SET updated_at = now()
        RETURNING id
      `;
      return conversation!.id;
    }
  }

  const [latest] = await sql<{ id: number }[]>`
    SELECT id FROM conversations
    WHERE remote_actor_id = ${actorId} AND (provider_id = ${userId} OR requester_id = ${userId})
    ORDER BY updated_at DESC LIMIT 1
  `;
  if (latest) return latest.id;

  const [general] = await sql<{ id: number }[]>`
    INSERT INTO conversations (offer_title, is_general, provider_id, remote_actor_id)
    VALUES ('', true, ${userId}, ${actorId})
    ON CONFLICT (provider_id, remote_actor_id) WHERE requester_id IS NULL AND is_general DO UPDATE SET updated_at = now()
    RETURNING id
  `;
  return general!.id;
}
