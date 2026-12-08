// HTML für „Mein Profil“ (/uebersicht): die persönliche Übersicht.
//
// Vier Bereiche:
//   - Kopf mit Profilbild und Links zur eigenen Anbieterseite und zum Bearbeiten
//   - eigene Angebote zum Verwalten (bald ablaufende zuerst)
//   - die neuesten Nachrichten
//   - Angebote von Anbietern, denen man folgt

import { html } from 'hono/html';
import type { CurrentUser } from '../auth/sessions.ts';
import type { Offer } from '../offers/repository.ts';
import type { ConversationSummary } from '../messages/repository.ts';
import type { FollowedProvider } from '../users/follows.ts';
import { DURATIONS } from '../offers/validation.ts';
import { needsExtensionPrompt } from '../offers/format.ts';
import { inboxList } from './messages.ts';
import { avatar, offerTile } from './profile.ts';

export const LATEST_MESSAGES = 3;
// So viele Angebote pro gefolgtem Anbieter; der Rest steht auf der Anbieterseite
const OFFERS_PER_PROVIDER = 4;

export function dashboard(options: {
  user: CurrentUser;
  avatarPath: string | null;
  ownOffers: Offer[];
  conversations: ConversationSummary[];
  followed: FollowedProvider[];
  followedOffers: Offer[];
}) {
  const { user, avatarPath, ownOffers, conversations, followed, followedOffers } = options;

  return html`
  <section class="dashboard">
    <header class="profile-head">
      ${avatar({ avatar_path: avatarPath, display_name: user.display_name })}
      <div>
        <h1>${user.display_name}</h1>
        <p><a href="/${user.username}">Meine Anbieterseite ansehen</a> · <a href="/profil">Profil bearbeiten</a></p>
      </div>
    </header>

    <div class="dashboard-columns">
      <div>
        <h2>Meine Angebote</h2>
        ${ownOffers.length === 0
          ? html`<p>Du hast noch nichts eingestellt.</p>`
          : html`<div class="profile-offers">${ownOffers.map((o) => offerTile(o, ownActions(o)))}</div>`}
      </div>

      <aside>
        <h2>Neueste Nachrichten</h2>
        ${conversations.length === 0
          ? html`<p class="meta">Noch keine Nachrichten.</p>`
          : inboxList(conversations.slice(0, LATEST_MESSAGES))}
        <p><a href="/nachrichten">Alle Nachrichten</a></p>
      </aside>
    </div>

    <h2>Von Anbietern, denen du folgst</h2>
    ${followed.length === 0
      ? html`<p class="meta">Du folgst noch niemandem. Auf jeder Anbieterseite gibt es dafür den Knopf „Folgen“.</p>`
      : followed.map((provider) => followedGroup(provider, followedOffers))}
  </section>`;
}

// Dezente Knöpfe unter einer eigenen Angebotskachel.
// "Verlängern" ist eingeklappt (details): erst ein Klick zeigt die Laufzeit-Auswahl.
function ownActions(offer: Offer) {
  return html`
  <div class="tile-actions">
    ${needsExtensionPrompt(offer) ? html`<span class="soon">läuft bald ab</span>` : ''}
    <a href="/angebote/${offer.id}/bearbeiten">Bearbeiten</a>
    <details>
      <summary>Verlängern</summary>
      <form method="post" action="/angebote/${offer.id}/verlaengern">
        <select name="days" aria-label="Verlängern um">
          ${DURATIONS.map((d) => html`<option value="${d}">${d} Tage</option>`)}
        </select>
        <button type="submit" class="link">OK</button>
      </form>
    </details>
    ${offer.status === 'active'
      ? html`<form method="post" action="/angebote/${offer.id}/vergeben">
          <button type="submit" class="link">Als vergeben markieren</button>
        </form>`
      : ''}
    <form method="post" action="/angebote/${offer.id}/loeschen" onsubmit="return confirm('Angebot wirklich löschen?')">
      <button type="submit" class="link danger">Löschen</button>
    </form>
  </div>`;
}

// Ein gefolgter Anbieter: Name mit Profilbild, darunter seine Angebote.
// Hat er mehr als OFFERS_PER_PROVIDER, führt ein Link zu allen.
function followedGroup(provider: FollowedProvider, allOffers: Offer[]) {
  const offers = allOffers.filter((offer) => offer.username === provider.username);
  const shown = offers.slice(0, OFFERS_PER_PROVIDER);
  return html`
  <div class="followed-group">
    <h3><a href="/${provider.username}">${avatar(provider)} ${provider.display_name}</a></h3>
    ${offers.length === 0
      ? html`<p class="meta">Gerade keine aktiven Angebote.</p>`
      : html`<div class="profile-offers">${shown.map((offer) => offerTile(offer))}</div>`}
    ${offers.length > shown.length
      ? html`<p><a href="/${provider.username}">Alle ${offers.length} Angebote ansehen →</a></p>`
      : ''}
  </div>`;
}
