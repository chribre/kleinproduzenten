// HTML of the dashboard "Meine Seite" (/uebersicht).
//
// Four sections (warnings from moderation above them, if any):
//   - header with profile picture and links to the own provider page and editing
//   - own badges, with a collapsed form to change them
//   - own offers to manage (ending soonest first)
//   - latest messages
//   - groups: invitations, own groups, founding one
//   - offers of followed providers
//   - followed accounts on other instances (@name@domain) with their offers

import { html } from 'hono/html';
import type { CurrentUser } from '../auth/sessions.ts';
import type { Offer } from '../offers/repository.ts';
import type { ConversationSummary } from '../messages/repository.ts';
import type { FollowedProvider } from '../users/follows.ts';
import { WARNING_REASONS, type Warning } from '../moderation/repository.ts';
import { DURATIONS } from '../offers/validation.ts';
import { categoryColor, formatRemainingUntil, needsExtensionPrompt, needsStillThereQuestion } from '../offers/format.ts';
import { offerIconUrl } from '../offers/product-icons.ts';
import type { RemoteFollow } from '../federation/follows.ts';
import type { RemoteOffer } from '../federation/remote-offers.ts';
import { inboxList } from './messages.ts';
import { groupsSection } from './groups.ts';
import type { MyGroup } from '../groups/repository.ts';
import { avatar, offerTile } from './profile.ts';
import { badgeCheckboxes, badgeList } from './badges.ts';
import type { Badge, BadgeLabel } from '../badges/repository.ts';

export const LATEST_MESSAGES = 3;
// Offers shown per followed provider; the rest is on the provider page
const OFFERS_PER_PROVIDER = 4;

export function dashboard(options: {
  user: CurrentUser;
  avatarPath: string | null;
  ownOffers: Offer[];
  conversations: ConversationSummary[];
  followed: FollowedProvider[];
  followedOffers: Offer[];
  remoteFollows: RemoteFollow[];
  remoteOffers: (RemoteOffer & { actor_id: number })[];
  remoteError: string; // failed attempt to follow, shown above the form
  remoteInput: string;
  groups: MyGroup[]; // own groups and open invitations
  warnings: Warning[]; // unread warnings from moderation
  badges: { all: Badge[]; selected: number[]; shown: BadgeLabel[] };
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
        <p><a href="/${user.username}">Meine Profilseite anzeigen</a> · <a href="/profil">Profil bearbeiten</a>
          · <a href="/konto">Konto und Anmeldung</a></p>
      </div>
    </header>

    ${badgesSection(options.badges)}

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

    ${groupsSection(options.groups)}

    <h2>Von Anbietern, denen du folgst</h2>
    ${followed.length === 0
      ? html`<p class="meta">Du folgst noch niemandem. Auf jeder Anbieterseite gibt es dafür den Knopf „Folgen“.</p>`
      : followed.map((provider) => followedGroup(provider, followedOffers))}

    ${remoteSection(options)}
  </section>`;
}

// Own badges: the chosen ones, below them the checkboxes (collapsed).
// Nothing at all when the instance has no badges.
function badgesSection(badges: Parameters<typeof dashboard>[0]['badges']) {
  if (badges.all.length === 0) return '';
  // Chosen but not shown yet: protected badges before moderation verified them
  const waiting = badges.all.filter((b) => badges.selected.includes(b.id) && !badges.shown.some((s) => s.id === b.id));
  return html`
  <div id="auszeichnungen" class="own-badges">
    <h2>Meine Auszeichnungen</h2>
    ${badges.shown.length === 0 && waiting.length === 0 ? html`<p class="meta">Noch keine gewählt.</p>` : badgeList(badges.shown)}
    ${waiting.length > 0
      ? html`<p class="hint">Wartet auf Prüfung durch die Moderation und ist bis dahin nirgends zu sehen:
          ${waiting.map((b) => b.name).join(', ')}</p>`
      : ''}
    <details>
      <summary>Auszeichnungen wählen</summary>
      <form method="post" action="/uebersicht/auszeichnungen" class="offer-form">
        ${badgeCheckboxes(badges.all, badges.selected)}
        <button type="submit" class="button">Speichern</button>
      </form>
    </details>
  </div>`;
}

// Subtle buttons below an own offer tile.
// "Verlängern" / "Erneut einstellen" is collapsed (details): a click shows the duration choice.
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
    <form method="post" action="/angebote/${offer.id}/loeschen" data-confirm="Angebot wirklich löschen?">
      <button type="submit" class="link danger">Löschen</button>
    </form>
  </div>`;
}

// Offer with a fixed duration: extend while running; afterwards re-list with one click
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

// Permanent offer: gently ask whether it is still available; re-list taken or paused ones
function permanentActions(offer: Offer) {
  if (offer.status === 'taken') {
    return html`<form method="post" action="/angebote/${offer.id}/noch-da"><button type="submit" class="link">Wieder anbieten</button></form>`;
  }
  if (!needsStillThereQuestion(offer)) return '';
  return html`
    <span class="soon">Gibt es das noch?</span>
    <form method="post" action="/angebote/${offer.id}/noch-da"><button type="submit" class="link">Ja, noch da</button></form>`;
}

// A followed provider: name with profile picture, their offers below.
// With more than OFFERS_PER_PROVIDER a link leads to all of them.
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

// Accounts on other instances: follow form, then one group per account.
// Their offers link to the original page; photos come from that server.
function remoteSection(options: Parameters<typeof dashboard>[0]) {
  const { remoteFollows, remoteOffers, remoteError, remoteInput } = options;
  return html`
    <h2 id="extern">Auf anderen Instanzen</h2>
    <p class="meta">Angebote von Konten, denen du hier folgst, siehst du hier und auf der Karte (nur du).</p>
    ${remoteError ? html`<p class="errors">${remoteError}</p>` : ''}
    <form method="post" action="/folgen-extern" class="inline-form">
      <input name="handle" required value="${remoteInput}" placeholder="@name@andere-instanz.de" aria-label="Konto auf einer anderen Instanz">
      <button type="submit">Folgen</button>
    </form>
    ${remoteFollows.map((account) => {
      const offers = remoteOffers.filter((offer) => offer.actor_id === account.actor_id);
      return html`
      <div class="followed-group">
        <h3><a href="/extern/${account.handle}">${account.name}</a>
          <span class="meta">@${account.handle}</span></h3>
        <form method="post" action="/folgen-extern/${account.actor_id}/entfolgen" class="inline">
          ${account.accepted ? '' : html`<span class="meta">wartet auf Bestätigung ·</span>`}
          <button type="submit" class="link danger">Entfolgen</button>
        </form>
        ${account.accepted && offers.length === 0 ? html`<p class="meta">Gerade keine aktiven Angebote.</p>` : ''}
        ${offers.length > 0
          ? html`<div class="profile-offers">${offers.slice(0, OFFERS_PER_PROVIDER).map(remoteTile)}</div>`
          : ''}
      </div>`;
    })}`;
}

function remoteTile(offer: RemoteOffer) {
  return html`
  <a class="offer-tile" href="${offer.url}" target="_blank" rel="noopener">
    ${offer.image_url
      ? html`<img src="${offer.image_url}" alt="" style="background:${categoryColor(offer.category)}">`
      : html`<img src="${offerIconUrl(offer.category)}" alt="" class="placeholder" style="background:${categoryColor(offer.category)}">`}
    <strong>${offer.title}</strong>
    <span class="price">${offer.price}</span>
    <span class="meta">${formatRemainingUntil(offer.ends_at)} · ${offer.domain}</span>
  </a>`;
}
