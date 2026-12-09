// HTML für das Postfach, einzelne Gespräche und das Anfrage-Formular.

import { html } from 'hono/html';
import type { Conversation, ConversationSummary, Message } from '../messages/repository.ts';
import { MAX_MESSAGE_LENGTH } from '../messages/repository.ts';
import { config } from '../config.ts';

const timeFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: config.timeZone });

// Formular für eine neue Nachricht: unter einem Angebot ("Anfragen") und auf
// der Anbieterseite ("Nachricht senden"). Nur für angemeldete Personen, die
// nicht selbst die Empfänger sind.
export function requestForm(
  action: string,
  options = { label: 'Nachricht an die anbietende Person', placeholder: 'Hallo, ist das Angebot noch verfügbar?', button: 'Anfragen' },
) {
  return html`
  <form method="post" action="${action}" class="request-form">
    <label>${options.label}
      <textarea name="body" rows="3" required maxlength="${MAX_MESSAGE_LENGTH}" placeholder="${options.placeholder}"></textarea>
    </label>
    <button type="submit" class="button">${options.button}</button>
  </form>`;
}

// Worum es im Gespräch geht, für das Postfach
function topic(c: ConversationSummary) {
  if (c.is_general) return c.i_am_provider ? 'Nachricht an dich' : 'Deine Nachricht';
  return `${c.i_am_provider ? 'Anfrage zu deinem Angebot' : 'Deine Anfrage'}: ${c.offer_title}`;
}

export function inbox(conversations: ConversationSummary[]) {
  if (conversations.length === 0) {
    return html`<h1>Nachrichten</h1>
      <p>Noch keine Nachrichten. Auf jeder Angebotsseite kannst du über „Anfragen“ Kontakt aufnehmen, auf jeder Anbieterseite über „Nachricht senden“.</p>`;
  }
  return html`<h1>Nachrichten</h1>${inboxList(conversations)}`;
}

// Die Liste der Gespräche (auch für die Übersicht, dort nur die neuesten)
export function inboxList(conversations: ConversationSummary[]) {
  return html`
  <ul class="inbox">
    ${conversations.map(
      (c) => html`
      <li class="${c.unread > 0 ? 'unread' : ''}">
        <a href="/nachrichten/${c.id}">
          <span class="inbox-top">
            <strong>${c.other_name}</strong>
            <span class="meta">${timeFormat.format(c.last_at)}</span>
          </span>
          <span class="meta">${topic(c)}</span>
          <span class="inbox-preview">${c.last_body.length > 100 ? c.last_body.slice(0, 97) + '…' : c.last_body}</span>
          ${c.unread > 0 ? html`<span class="badge">${c.unread} neu</span>` : ''}
        </a>
      </li>`,
    )}
  </ul>`;
}

export function conversationPage(conversation: Conversation, messages: Message[], myId: number) {
  // Bei allgemeinen Nachrichten gibt es kein Angebot, auf das wir verweisen
  const about = conversation.is_general
    ? html`Allgemeine Nachricht`
    : conversation.offer_id
      ? html`Zum Angebot: <a href="/${conversation.provider_username}/${conversation.offer_id}">${conversation.offer_title}</a>`
      : html`Zum Angebot: ${conversation.offer_title} (gelöscht)`;

  return html`
  <p><a href="/nachrichten">← Alle Nachrichten</a></p>
  <h1>${conversation.other_name}</h1>
  <p class="meta">${about} · <a href="/${conversation.other_username}">Anbieterseite</a></p>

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
