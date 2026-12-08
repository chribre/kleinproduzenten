// HTML für Anbieterseiten (/benutzername) und das Formular „Mein Profil“.

import { html } from 'hono/html';
import { config } from '../config.ts';
import type { Profile } from '../users/profile.ts';
import type { Offer } from '../offers/repository.ts';
import { categoryColor, formatPrice, formatQuantity, formatRemaining, imageUrl, offerUrl } from '../offers/format.ts';
import { errorList } from './layout.ts';

// Profilbild oder, solange es keins gibt, der erste Buchstabe des Namens im Kreis
function avatar(profile: Profile) {
  if (profile.avatar_path) {
    return html`<img class="avatar" src="/uploads/${profile.avatar_path}" alt="">`;
  }
  return html`<span class="avatar initial" aria-hidden="true">${profile.display_name.charAt(0).toUpperCase()}</span>`;
}

export function profilePage(profile: Profile, offers: Offer[], isOwn: boolean) {
  const hasLocation = profile.lat !== null && profile.lon !== null;

  return html`
  <section class="profile">
    <header class="profile-head">
      ${avatar(profile)}
      <div>
        <h1>${profile.display_name}</h1>
        <p class="meta">@${profile.username}${profile.place_name ? html` · ${profile.place_name}` : ''}</p>
        ${isOwn ? html`<p><a href="/profil">Profil bearbeiten</a></p>` : ''}
      </div>
    </header>

    <div class="profile-columns">
      <div>
        ${profile.bio ? html`<div class="description">${profile.bio}</div>` : ''}
        ${profile.availability
          ? html`<h2>Verfügbarkeit</h2><p>${profile.availability}</p>`
          : ''}

        <h2>Angebote (${offers.length})</h2>
        ${offers.length === 0
          ? html`<p class="meta">Gerade keine aktiven Angebote.</p>`
          : html`<div class="profile-offers">${offers.map(offerTile)}</div>`}
        <p><a href="/?anbieter=${profile.username}">Alle Angebote auf der Karte zeigen</a></p>
      </div>

      ${hasLocation
        ? html`<aside>
            <h2>Ort</h2>
            <div id="map" class="map small"
              data-style="${config.mapStyleUrl}" data-lat="${profile.lat}" data-lon="${profile.lon}" data-zoom="13"
              data-offer-lat="${profile.lat}" data-offer-lon="${profile.lon}"
              data-exact="${profile.location_is_exact_public ? 'yes' : 'no'}"></div>
            <p class="meta">${profile.location_is_exact_public ? 'Genauer Ort' : 'Ungefährer Ort (Umkreis ca. 400 m)'}</p>
          </aside>`
        : ''}
    </div>
  </section>
  ${hasLocation ? html`<script src="/static/offer-map.js"></script>` : ''}`;
}

function offerTile(offer: Offer) {
  const quantity = formatQuantity(offer);
  return html`
  <a class="offer-tile" href="${offerUrl(offer)}">
    <img src="${imageUrl(offer)}" alt="" class="${offer.image_path ? '' : 'placeholder'}" style="background:${categoryColor(offer.category)}">
    <strong>${offer.title}</strong>
    <span class="price">${formatPrice(offer)}</span>
    <span class="meta">${quantity ? html`${quantity} · ` : ''}${formatRemaining(offer)}</span>
  </a>`;
}

export function profileForm(values: Record<string, string>, errors: string[]) {
  const v = (name: string) => values[name] ?? '';
  return html`
  <h1>Mein Profil</h1>
  <p class="hint">Diese Angaben stehen auf deiner Anbieterseite. Alles außer dem Namen ist freiwillig.</p>
  ${errorList(errors)}
  <form method="post" action="/profil" class="offer-form">
    <label>Name
      <input name="display_name" required maxlength="60" value="${v('display_name')}">
    </label>
    <label>Beschreibung
      <textarea name="bio" rows="5" maxlength="2000" placeholder="Wer bist du, was baust du an?">${v('bio')}</textarea>
    </label>
    <label>Verfügbarkeitszeiten
      <input name="availability" maxlength="300" value="${v('availability')}" placeholder="z. B. Sa 9–12 Uhr, sonst nach Absprache">
    </label>
    <fieldset>
      <legend>Ort</legend>
      <p class="hint">Tippe auf die Karte. Öffentlich gezeigt wird nur ein Umkreis von etwa 400 m.</p>
      <div id="pick-map" class="map small" data-style="${config.mapStyleUrl}"
        data-lat="${config.mapCenter.lat}" data-lon="${config.mapCenter.lon}" data-zoom="${config.mapCenter.zoom}"></div>
      <input type="hidden" name="lat" id="lat" value="${v('lat')}">
      <input type="hidden" name="lon" id="lon" value="${v('lon')}">
      <label>Ortsbezeichnung
        <input name="place_name" maxlength="100" value="${v('place_name')}" placeholder="z. B. Mirow">
      </label>
      <label class="check"><input type="checkbox" name="exact_public" ${v('exact_public') === 'on' ? 'checked' : ''}>
        Genauen Ort öffentlich zeigen (z. B. für Hofladen)</label>
    </fieldset>
    <button type="submit" class="button">Speichern</button>
  </form>
  <script src="/static/pick-location.js"></script>`;
}
