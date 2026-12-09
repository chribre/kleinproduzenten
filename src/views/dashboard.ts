// HTML für „Meine Seite“ (/uebersicht): die persönliche Übersicht.
//
// Vier Bereiche (darüber, falls vorhanden, Warnungen der Moderation):
//   - Kopf mit Profilbild und Links zur eigenen Anbieterseite und zum Bearbeiten
//   - eigene Angebote zum Verwalten (bald ablaufende zuerst)
//   - die neuesten Nachrichten
//   - Angebote von Anbietern, denen man folgt

import { html } from 'hono/html';
import type { CurrentUser } from '../auth/sessions.ts';
import type { Offer } from '../offers/repository.ts';
import type { ConversationSummary } from '../messages/repository.ts';
import type { FollowedProvider } from '../users/follows.ts';
import { WARNING_REASONS, type Warning } from '../moderation/repository.ts';
import { DURATIONS } from '../offers/validation.ts';
import { needsExtensionPrompt, needsStillThereQuestion } from '../offers/format.ts';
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
  warnings: Warning[]; // ungelesene Warnungen der Moderation
}) {
  const { user, avatarPath, ownOffers, conversations, followed, followedOffers, warnings } = options;

  return html`
  <section class="dashboard">
    ${warnings.map(
      (w) => html`<div class="warning-box">
        <strong>Hinweis der Moderation: ${WARNING_REASONS[w.reason]}</strong>
        ${w.message ? html`<p>${w.message}</p>` : ''}
        <p class="meta">Bitte beachte die <a href="/ueber">Hausregeln</a>. Bei Fragen kannst du der Instanzleitung schreiben.</p>
        <form method="post" action="/warnungen/${w.id}/verstanden"><button type="submit" class="secondary">Verstanden</button></form>
      </div>`,
    )}
    <header class="profile-head">
      ${avatar({ avatar_path: avatarPath, display_name: user.display_name })}
      <div>
        <h1>${user.display_name}</h1>
        <p><a href="/${user.username}">Meine Profilseite anzeigen</a> · <a href="/profil">Profil bearbeiten</a></p>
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
// "Verlängern" / "Erneut einstellen" ist eingeklappt (details): erst ein Klick zeigt die Laufzeit-Auswahl.
function ownActions(offer: Offer) {
  const running = offer.status === 'active' && offer.ends_at.getTime() > Date.now();
  return html`
  <div class="tile-actions">
    ${needsExtensionPrompt(offer) ? html`<span class="soon">läuft bald ab</span>` : ''}
    ${offer.is_permanent ? permanentActions(offer) : durationActions(offer, running)}
    <a href="/angebote/${offer.id}/bearbeiten">Bearbeiten</a>
    ${offer.status === 'active' && (running || offer.is_permanent)
      ? html`<form method="post" action="/angebote/${offer.id}/vergeben">
          <button type="submit" class="link">Als vergeben markieren</button>
        </form>`
      : ''}
    <form method="post" action="/angebote/${offer.id}/loeschen" onsubmit="return confirm('Angebot wirklich löschen?')">
      <button type="submit" class="link danger">Löschen</button>
    </form>
  </div>`;
}

// Angebot mit fester Laufzeit: verlängern, solange es läuft; danach mit einem Klick erneut einstellen
function durationActions(offer: Offer, running: boolean) {
  return html`
    <details>
      <summary>${running ? 'Verlängern' : 'Erneut einstellen'}</summary>
      <form method="post" action="/angebote/${offer.id}/verlaengern">
        <select name="days" aria-label="${running ? 'Verlängern um' : 'Laufzeit'}">
          ${DURATIONS.map((d) => html`<option value="${d}">${d} Tage</option>`)}
        </select>
        <button type="submit" class="link">OK</button>
      </form>
    </details>`;
}

// Dauerangebot: dezent nachfragen, ob es das noch gibt; vergebene oder pausierte wieder anbieten
function permanentActions(offer: Offer) {
  if (offer.status === 'taken') {
    return html`<form method="post" action="/angebote/${offer.id}/noch-da"><button type="submit" class="link">Wieder anbieten</button></form>`;
  }
  if (!needsStillThereQuestion(offer)) return '';
  return html`
    <span class="soon">Gibt es das noch?</span>
    <form method="post" action="/angebote/${offer.id}/noch-da"><button type="submit" class="link">Ja, noch da</button></form>`;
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
