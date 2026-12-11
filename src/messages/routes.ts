// Messages: requests, inbox, conversation, replies.
//
//   POST /angebote/11/anfragen   new request about an offer (or another message in the same conversation)
//   POST /username/nachricht     general message from the provider page
//   GET  /angebote/extern/3      request about an offer on another instance (form)
//   POST /angebote/extern/3      send it there
//   GET  /nachrichten            inbox
//   GET  /nachrichten/5          one conversation; marks it as read
//   POST /nachrichten/5          reply
//
// Conversations with people on other instances are sent and received as
// ActivityPub direct messages (src/federation/messages.ts).

import { notifyLater } from './notify.ts';
import { canSeeOffer } from '../groups/repository.ts';
import { Hono } from 'hono';
import { requireUser } from '../auth/sessions.ts';
import { layout, notFound } from '../views/layout.ts';
import { conversationPage, inbox, remoteRequestPage } from '../views/messages.ts';
import { deliverMessage } from '../federation/messages.ts';
import { findRemoteOffer } from '../federation/remote-offers.ts';
import { getOffer } from '../offers/repository.ts';
import { getProfile } from '../users/profile.ts';
import {
  MAX_MESSAGE_LENGTH,
  countUnread,
  findRemoteConversation,
  getConversation,
  getMessages,
  listConversations,
  markRead,
  reply,
  startOrContinue,
  startOrContinueGeneral,
  startOrContinueRemote,
} from './repository.ts';

export const messageRoutes = new Hono();

// Message text from the form; null if empty or too long
async function readBody(c: { req: { parseBody: () => Promise<unknown> } }): Promise<string | null> {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const body = (form['body'] ?? '').trim();
  if (body.length === 0 || body.length > MAX_MESSAGE_LENGTH) return null;
  return body;
}

messageRoutes.post('/angebote/:id{[0-9]+}/anfragen', requireUser, async (c) => {
  const user = c.get('user')!;
  const offer = await getOffer(Number(c.req.param('id')));
  const body = await readBody(c);

  // Only active offers, not your own, and only with text
  if (!offer || !offer.is_active || offer.user_id === user.id || !body || !(await canSeeOffer(offer, user.id))) {
    return c.redirect(offer ? `/${offer.username}/${offer.id}` : '/');
  }

  const conversationId = await startOrContinue({
    offerId: offer.id,
    offerTitle: offer.title,
    providerId: offer.user_id,
    requesterId: user.id,
    body,
  });
  notifyLater(conversationId, user.id);
  return c.redirect(`/nachrichten/${conversationId}`);
});

messageRoutes.post('/:username{[a-z0-9_]{3,30}}/nachricht', requireUser, async (c) => {
  const user = c.get('user')!;
  const provider = await getProfile(c.req.param('username') ?? '');
  if (!provider) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);

  const body = await readBody(c);
  // No messages to yourself; without text back to the provider page
  if (provider.id === user.id || !body) return c.redirect(`/${provider.username}`);

  const conversationId = await startOrContinueGeneral({ providerId: provider.id, requesterId: user.id, body });
  notifyLater(conversationId, user.id);
  return c.redirect(`/nachrichten/${conversationId}`);
});

// An offer on another instance: show the form, or the conversation if it exists
messageRoutes.get('/angebote/extern/:id{[0-9]+}', requireUser, async (c) => {
  const user = c.get('user')!;
  const offer = await findRemoteOffer(Number(c.req.param('id')), user.id);
  if (!offer) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  const existing = await findRemoteConversation(offer.ap_id, user.id);
  if (existing) return c.redirect(`/nachrichten/${existing}`);
  return c.html(layout({ title: offer.title, user, body: remoteRequestPage(offer) }));
});

messageRoutes.post('/angebote/extern/:id{[0-9]+}', requireUser, async (c) => {
  const user = c.get('user')!;
  const offer = await findRemoteOffer(Number(c.req.param('id')), user.id);
  if (!offer) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  const body = await readBody(c);
  if (!body) return c.redirect(`/angebote/extern/${offer.id}`);

  const { conversationId, messageId } = await startOrContinueRemote({ remoteOffer: offer, requesterId: user.id, body });
  await deliverMessage(messageId);
  return c.redirect(`/nachrichten/${conversationId}`);
});

messageRoutes.get('/nachrichten', requireUser, async (c) => {
  const user = c.get('user')!;
  const conversations = await listConversations(user.id);
  return c.html(layout({ title: 'Nachrichten', user, body: inbox(conversations) }));
});

messageRoutes.get('/nachrichten/:id{[0-9]+}', requireUser, async (c) => {
  const user = c.get('user')!;
  const conversation = await getConversation(Number(c.req.param('id')), user.id);
  if (!conversation) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);

  await markRead(conversation.id, user.id);
  // The unread count in the header is outdated after reading
  user.unread = await countUnread(user.id);
  const messages = await getMessages(conversation.id);
  return c.html(layout({ title: conversation.other_name, user, body: conversationPage(conversation, messages, user.id) }));
});

messageRoutes.post('/nachrichten/:id{[0-9]+}', requireUser, async (c) => {
  const user = c.get('user')!;
  const conversationId = Number(c.req.param('id'));
  const body = await readBody(c);
  if (body) {
    const messageId = await reply(conversationId, user.id, body);
    if (!messageId) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
    await deliverMessage(messageId); // only for conversations with another instance
    notifyLater(conversationId, user.id);
  }
  return c.redirect(`/nachrichten/${conversationId}`);
});
