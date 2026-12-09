// HTML für Anbieterseiten (/benutzername) und das Formular „Profil bearbeiten“.

import { badgeCheckboxes, badgeList } from './badges.ts';
import type { Badge } from '../badges/repository.ts';
import { asset } from './asset.ts';
import { html } from 'hono/html';
import { config } from '../config.ts';
import { MAX_GALLERY_IMAGES, type GalleryImage, type Profile } from '../users/profile.ts';
import type { CurrentUser } from '../auth/sessions.ts';
import { uploadUrl } from '../uploads.ts';
import { requestForm } from './messages.ts';
import { reportForm } from './report.ts';
import type { Offer } from '../offers/repository.ts';
import { categoryColor, formatPrice, formatQuantity, formatRemaining, imageUrl, offerUrl } from '../offers/format.ts';
import { errorList } from './layout.ts';

// Profilbild oder, solange es keins gibt, der erste Buchstabe des Namens im Kreis
export function avatar(profile: { avatar_path: string | null; display_name: string }) {
  if (profile.avatar_path) {
    return html`<img class="avatar" src="${uploadUrl(profile.avatar_path)}" alt="">`;
  }
  return html`<span class="avatar initial" aria-hidden="true">${profile.display_name.charAt(0).toUpperCase()}</span>`;
}

export function profilePage(options: {
  profile: Profile;
  offers: Offer[];
  gallery: GalleryImage[];
  viewer: CurrentUser | null; // wer die Seite gerade ansieht (null = nicht angemeldet)
  following: boolean; // folgt die ansehende Person diesem Anbieter schon?
}) {
  const { profile, offers, gallery, viewer, following } = options;
  const isOwn = viewer?.id === profile.id;
  const hasLocation = profile.lat !== null && profile.lon !== null;

  // Orte der Angebote für die kleine Karte, jeder Ort nur einmal.
  // Es sind die öffentlichen (meist vergröberten) Orte, wie auf der großen Karte.
  const places = [...new Set(offers.map((o) => JSON.stringify([o.lon, o.lat])))].map((p) => JSON.parse(p));

  return html`
  <section class="profile">
    <header class="profile-head">
      ${avatar(profile)}
      <div>
        <h1>${profile.display_name}</h1>
        <p class="meta">@${profile.username}${profile.place_name ? html` · ${profile.place_name}` : ''}${profile.account_type === 'gewerblich' ? ' · gewerblich' : ''}</p>
        ${badgeList(profile.badges)}
        ${profile.website
          ? html`<p><a href="${profile.website}" rel="noopener nofollow" target="_blank">${profile.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a></p>`
          : ''}
        ${isOwn ? html`<p><a href="/profil">Profil bearbeiten</a></p>` : ''}
        ${viewer && !isOwn
          ? html`<form method="post" action="/${profile.username}/${following ? 'entfolgen' : 'folgen'}" class="inline">
              <button type="submit" class="${following ? 'secondary' : ''}">${following ? 'Gefolgt ✓' : 'Folgen'}</button>
            </form>`
          : ''}
      </div>
    </header>

    ${gallery.length > 0 ? galleryRow(gallery, profile.display_name) : ''}

    <div class="profile-columns">
      <div>
        ${profile.bio ? html`<div class="description">${profile.bio}</div>` : ''}
        ${profile.availability
          ? html`<h2>Verfügbarkeit</h2><p>${profile.availability}</p>`
          : ''}

        <h2>Angebote (${offers.length})</h2>
        ${offers.length === 0
          ? html`<p class="meta">Gerade keine aktiven Angebote.</p>`
          : html`<div class="profile-offers">${offers.map((offer) => offerTile(offer))}</div>`}
        <p><a href="/?anbieter=${profile.username}">Alle Angebote auf der Karte zeigen</a></p>
      </div>

      <aside>
        ${isOwn ? '' : contactBox(profile, viewer)}
        ${hasLocation
          ? html`
            <h2>Ort</h2>
            <div id="map" class="map small"
              data-style="${config.mapStyleUrl}" data-lat="${profile.lat}" data-lon="${profile.lon}" data-zoom="13"
              data-offer-lat="${profile.lat}" data-offer-lon="${profile.lon}"
              data-exact="${profile.location_is_exact_public ? 'yes' : 'no'}"
              data-places="${JSON.stringify(places)}"></div>
            <p class="meta">${profile.location_is_exact_public ? 'Genauer Standort' : 'Ungefährer Standort (Umkreis ca. 400 m)'}${places.length > 0 ? html`, <span class="dot"></span> Orte der Angebote` : ''}</p>`
          : ''}
      </aside>
    </div>
  </section>
  ${hasLocation ? html`<script src="${asset('offer-map.js')}"></script>` : ''}`;
}

// Bilderreihe unter dem Kopf. Ein Klick öffnet das Bild in voller Größe.
function galleryRow(gallery: GalleryImage[], name: string) {
  return html`
  <div class="gallery">
    ${gallery.map(
      (image, i) => html`<a href="${uploadUrl(image.path)}" target="_blank">
        <img src="${uploadUrl(image.path)}" alt="Bild ${i + 1} von ${name}" loading="lazy">
      </a>`,
    )}
  </div>`;
}

// Nachricht an die Anbieterin oder den Anbieter, ohne Bezug auf ein Angebot
function contactBox(profile: Profile, viewer: CurrentUser | null) {
  return html`
  <h2>Kontakt</h2>
  ${viewer
    ? requestForm(`/${profile.username}/nachricht`, {
        label: `Nachricht an ${profile.display_name}`,
        placeholder: '',
        button: 'Nachricht senden',
      })
    : html`<p><a class="button" href="/anmelden">Zum Schreiben anmelden</a></p>`}`;
}

// Kachel für ein Angebot. actions: Knöpfe unter der Kachel (nur in der eigenen Übersicht)
export function offerTile(offer: Offer, actions: unknown = '') {
  const quantity = formatQuantity(offer);
  const tile = html`
  <a class="offer-tile" href="${offerUrl(offer)}">
    <img src="${imageUrl(offer)}" alt="" class="${offer.image_path ? '' : 'placeholder'}" style="background:${categoryColor(offer.category)}">
    <strong>${offer.title}</strong>
    <span class="price">${formatPrice(offer)}</span>
    <span class="meta">${quantity ? html`${quantity} · ` : ''}${formatRemaining(offer)}</span>
    ${badgeList(offer.badges, true)}
  </a>`;
  if (!actions) return tile;
  return html`<div class="own-tile ${offer.is_active ? '' : 'inactive'}">${tile}${actions}</div>`;
}

export function profileForm(
  values: Record<string, string>,
  errors: string[],
  images: { avatar: string | null; gallery: GalleryImage[] },
  badges: { all: Badge[]; selected: number[] },
) {
  const v = (name: string) => values[name] ?? '';
  return html`
  <h1>Profil bearbeiten</h1>
  <p class="hint">Diese Angaben stehen auf deiner Anbieterseite. Name und Standort sind Pflicht, alles andere ist freiwillig.</p>
  ${errorList(errors)}
  <form method="post" action="/profil" class="offer-form" enctype="multipart/form-data">
    <label>Name
      <input name="display_name" required maxlength="60" value="${v('display_name')}">
    </label>
    <label>Beschreibung
      <textarea name="bio" rows="5" maxlength="2000" placeholder="Wer bist du, was baust du an?">${v('bio')}</textarea>
    </label>
    <fieldset>
      <legend>Bilder</legend>
      <p class="hint">JPEG, PNG oder WebP, je höchstens 5 MB.</p>
      ${images.avatar
        ? html`<div class="image-choice">
            <img class="avatar" src="${uploadUrl(images.avatar)}" alt="Aktuelles Profilbild">
            <label class="check"><input type="checkbox" name="remove_avatar"> Profilbild entfernen</label>
          </div>`
        : ''}
      <label>${images.avatar ? 'Neues Profilbild' : 'Profilbild'}
        <input type="file" name="avatar" accept="image/jpeg,image/png,image/webp">
      </label>

      ${images.gallery.length > 0
        ? html`<p>Galerie – zum Entfernen anhaken:</p>
          <div class="gallery-edit">
            ${images.gallery.map(
              (image) => html`<label>
                <img src="${uploadUrl(image.path)}" alt="">
                <span><input type="checkbox" name="remove_image" value="${image.id}"> entfernen</span>
              </label>`,
            )}
          </div>`
        : ''}
      <label>Bilder zur Galerie hinzufügen (mehrere möglich, insgesamt bis ${MAX_GALLERY_IMAGES})
        <input type="file" name="gallery" accept="image/jpeg,image/png,image/webp" multiple>
      </label>
    </fieldset>
    <label>Verfügbarkeitszeiten
      <input name="availability" maxlength="300" value="${v('availability')}" placeholder="z. B. Sa 9–12 Uhr, sonst nach Absprache">
    </label>
    <fieldset>
      <legend>Kontoart</legend>
      <label class="check"><input type="radio" name="account_type" value="privat" ${v('account_type') !== 'gewerblich' ? 'checked' : ''}> Privat (eigener Garten, Hobby)</label>
      <label class="check"><input type="radio" name="account_type" value="gewerblich" ${v('account_type') === 'gewerblich' ? 'checked' : ''}> Gewerblich (Hof, Gärtnerei, Betrieb)</label>
    </fieldset>
    <label>Eigene Webseite (freiwillig)
      <input name="website" maxlength="200" value="${v('website')}" placeholder="z. B. www.mein-hof.de">
    </label>
    <fieldset>
      <legend>Ort</legend>
      <p class="hint">Bitte gib deinen Standort an, der für die meisten deiner Angebote gilt. Im Zweifelsfall reicht es, ungefähr auf deinen Ort zu tippen. Öffentlich gezeigt wird nur ein Umkreis von etwa 400 m.</p>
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
    ${badgeCheckboxes(badges.all, badges.selected)}
    <button type="submit" class="button">Speichern</button>
  </form>
  <script src="${asset('pick-location.js')}"></script>`;
}
