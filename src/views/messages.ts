// HTML of the inbox, single conversations and the request form.

import { html } from 'hono/html';
import type { Conversation, ConversationSummary, Message } from '../messages/repository.ts';
import { MAX_MESSAGE_LENGTH } from '../messages/repository.ts';
import { config } from '../config.ts';
import type { RemoteOffer } from '../federation/remote-offers.ts';
import { categoryColor, categoryLabel } from '../offers/format.ts';
import { offerIconUrl } from '../offers/product-icons.ts';

const timeFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: config.timeZone });

// Form for a new message: below an offer ("Anfragen") and on the provider
// page ("Nachricht senden"). Only for signed-in people who are not the
// recipient themselves.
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

// What the conversation is about, for the inbox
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

// List of conversations (also on the dashboard, there only the latest)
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
  // General messages have no offer to link to. Offers and people on
  // another server are linked there.
  const about = conversation.is_general
    ? html`Allgemeine Nachricht`
    : conversation.offer_id
      ? html`Zum Angebot: <a href="/${conversation.provider_username}/${conversation.offer_id}">${conversation.offer_title}</a>`
      : conversation.remote_offer_url
        ? html`Zum Angebot: <a href="${conversation.remote_offer_url}" target="_blank" rel="noopener">${conversation.offer_title}</a>`
        : html`Zum Angebot: ${conversation.offer_title} (nicht mehr da)`;
  const other = conversation.other_handle
    ? html`<a href="/extern/${conversation.other_handle}">@${conversation.other_handle}</a>`
    : html`<a href="/${conversation.other_username}">Anbieterseite</a>`;

  return html`
  <p><a href="/nachrichten">← Alle Nachrichten</a></p>
  <h1>${conversation.other_name}</h1>
  <p class="meta">${about} · ${other}</p>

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

// Writing to the provider of an offer on another instance. The message is
// sent there; answers arrive in the inbox here.
export function remoteRequestPage(offer: RemoteOffer) {
  return html`
  <article class="offer-detail">
    <img class="offer-image ${offer.image_url ? '' : 'placeholder'}" src="${offer.image_url || offerIconUrl(offer.category)}" alt=""
      style="background:${categoryColor(offer.category)}">
    <p class="category">${categoryLabel(offer.category)}</p>
    <h1>${offer.title}</h1>
    <p class="price">${offer.price}</p>
    ${offer.description ? html`<div class="description">${offer.description}</div>` : ''}
    <dl>
      <dt>Anbieter</dt><dd>${offer.provider_name} · ${offer.domain}</dd>
      ${offer.place_name ? html`<dt>Ort</dt><dd>${offer.place_name} (ungefähr)</dd>` : ''}
    </dl>
    <p><a href="${offer.url}" target="_blank" rel="noopener">Auf ${offer.domain} ansehen</a></p>
    ${requestForm(`/angebote/extern/${offer.id}`, {
      label: `Nachricht an ${offer.provider_name} (wird an ${offer.domain} geschickt)`,
      placeholder: 'Hallo, ist das Angebot noch verfügbar?',
      button: 'Anfragen',
    })}
  </article>`;
}
