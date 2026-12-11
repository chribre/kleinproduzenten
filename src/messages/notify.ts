// Mail when a new message arrives (only when mail is configured, src/mail.ts).
//
// To keep the inbox calm there is one mail per conversation until the person
// has read it: only the first unread message sends one. The mail holds no
// message text, only who wrote and a link to the conversation.

import { sql } from '../db.ts';
import { config } from '../config.ts';
import { mail, trySend } from '../mail.ts';

// senderId: null for a message from someone on another server
export async function notifyNewMessage(conversationId: number, senderId: number | null): Promise<void> {
  if (!mail.enabled) return;

  // Local people in the conversation, except the sender, with a confirmed
  // address and exactly one unread message there (the new one)
  const recipients = await sql<{ email: string; display_name: string; sender_name: string; offer_title: string; is_general: boolean }[]>`
    SELECT u.email, u.display_name, c.offer_title, c.is_general,
           COALESCE(sender.display_name, NULLIF(remote.name, ''), remote.username, 'Jemand') AS sender_name
    FROM conversations c
    JOIN users u ON u.id IN (c.provider_id, c.requester_id)
    LEFT JOIN users sender ON sender.id = ${senderId}
    LEFT JOIN remote_actors remote ON remote.id = c.remote_actor_id
    WHERE c.id = ${conversationId}
      AND u.id IS DISTINCT FROM ${senderId}
      AND u.status = 'active' AND u.email_confirmed
      AND (SELECT count(*) FROM messages m
           WHERE m.conversation_id = c.id AND m.sender_id IS DISTINCT FROM u.id AND m.read_at IS NULL) = 1
  `;

  for (const r of recipients) {
    const about = r.is_general || !r.offer_title ? '' : ` zu „${r.offer_title}“`;
    await trySend({
      to: r.email,
      subject: `Neue Nachricht von ${r.sender_name} · ${config.instanceName}`,
      text: `Hallo ${r.display_name},

${r.sender_name} hat dir auf ${config.instanceName} eine Nachricht${about} geschickt.

Zum Gespräch:
${config.publicUrl}/nachrichten/${conversationId}

Weitere Nachrichten in diesem Gespräch melden wir erst wieder, wenn du es gelesen hast.
`,
    });
  }
}

// For routes: send in the background, so the sender does not wait for the mail server
export function notifyLater(conversationId: number, senderId: number | null): void {
  notifyNewMessage(conversationId, senderId).catch((error) => console.error('Message notification failed:', error));
}
