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
import { myOffersList } from './offers.ts';
import { inboxList } from './messages.ts';
import { avatar, offerTile } from './profile.ts';

export const LATEST_MESSAGES = 3;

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
        <p><a class="button small" href="/angebote/neu">Neues Angebot einstellen</a></p>
        ${myOffersList(ownOffers)}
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
      : html`
        <p class="followed">${followed.map(
          (p) => html`<a href="/${p.username}">${avatar(p)} ${p.display_name}</a>`,
        )}</p>
        ${followedOffers.length === 0
          ? html`<p class="meta">Gerade keine aktiven Angebote.</p>`
          : html`<div class="profile-offers">${followedOffers.map(offerTile)}</div>`}`}
  </section>`;
}
