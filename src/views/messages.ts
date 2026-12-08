// HTML für das Postfach, einzelne Gespräche und das Anfrage-Formular.

import { html } from 'hono/html';
import type { Conversation, ConversationSummary, Message } from '../messages/repository.ts';
import { MAX_MESSAGE_LENGTH } from '../messages/repository.ts';
import { config } from '../config.ts';

const timeFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: config.timeZone });

// Formular unter einem Angebot (nur für angemeldete Personen, die nicht selbst anbieten)
export function requestForm(action: string) {
  return html`
  <form method="post" action="${action}" class="request-form">
    <label>Nachricht an die anbietende Person
      <textarea name="body" rows="3" required maxlength="${MAX_MESSAGE_LENGTH}">Hallo, ist das Angebot noch verfügbar?</textarea>
    </label>
    <button type="submit" class="button">Anfragen</button>
  </form>`;
}

export function inbox(conversations: ConversationSummary[]) {
  if (conversations.length === 0) {
    return html`<h1>Nachrichten</h1>
      <p>Noch keine Nachrichten. Auf jeder Angebotsseite kannst du über „Anfragen“ Kontakt aufnehmen.</p>`;
  }
  return html`
  <h1>Nachrichten</h1>
  <ul class="inbox">
    ${conversations.map(
      (c) => html`
      <li class="${c.unread > 0 ? 'unread' : ''}">
        <a href="/nachrichten/${c.id}">
          <span class="inbox-top">
            <strong>${c.other_name}</strong>
            <span class="meta">${timeFormat.format(c.last_at)}</span>
          </span>
          <span class="meta">${c.i_am_provider ? 'Anfrage zu deinem Angebot' : 'Deine Anfrage'}: ${c.offer_title}</span>
          <span class="inbox-preview">${c.last_body.length > 100 ? c.last_body.slice(0, 97) + '…' : c.last_body}</span>
          ${c.unread > 0 ? html`<span class="badge">${c.unread} neu</span>` : ''}
        </a>
      </li>`,
    )}
  </ul>`;
}

export function conversationPage(conversation: Conversation, messages: Message[], myId: number) {
  const offerLink = conversation.offer_id
    ? html`<a href="/${conversation.provider_username}/${conversation.offer_id}">${conversation.offer_title}</a>`
    : html`${conversation.offer_title} (gelöscht)`;

  return html`
  <p><a href="/nachrichten">← Alle Nachrichten</a></p>
  <h1>${conversation.other_name}</h1>
  <p class="meta">Zum Angebot: ${offerLink} · <a href="/${conversation.other_username}">Anbieterseite</a></p>

  <ol class="thread">
    ${messages.map(
      (m) => html`
      <li class="${m.sender_id === myId ? 'mine' : 'theirs'}">
        <div class="bubble">${m.body}</div>
        <span class="meta">${m.sender_id === myId ? 'Du' : m.sender_name} · ${timeFormat.format(m.created_at)}</span>
      </li>`,
    )}
  </ol>

  <form method="post" action="/nachrichten/${conversation.id}" class="reply-form">
    <label>Antwort
      <textarea name="body" rows="3" required maxlength="${MAX_MESSAGE_LENGTH}"></textarea>
    </label>
    <button type="submit" class="button">Senden</button>
  </form>`;
}
