// HTML für alles rund um Angebote: Karte, Detailseite, Formular, "Meine Angebote".

import { html } from 'hono/html';
import { config } from '../config.ts';
import { categories } from '../offers/categories.ts';
import type { Offer } from '../offers/repository.ts';
import { DURATIONS, UNITS } from '../offers/validation.ts';
import {
  categoryColor,
  categoryLabel,
  formatDate,
  formatPrice,
  formatQuantity,
  formatRemaining,
  imageUrl,
  needsExtensionPrompt,
  offerUrl,
} from '../offers/format.ts';
import { errorList } from './layout.ts';
import { requestForm } from './messages.ts';
import { uploadUrl } from '../uploads.ts';

// Kartenbibliothek MapLibre: wird von unserem eigenen Server ausgeliefert,
// nicht von einem fremden CDN (Datenschutz).
export const mapHead = html`
  <link rel="stylesheet" href="/vendor/maplibre-gl.css">
  <script src="/vendor/maplibre-gl.js"></script>`;

// Einstellungen für das Karten-Skript, als data-Attribute am Kartenelement
function mapAttributes() {
  return html`data-style="${config.mapStyleUrl}"
    data-lat="${config.mapCenter.lat}" data-lon="${config.mapCenter.lon}" data-zoom="${config.mapCenter.zoom}"`;
}

// Startseite: Karte über den ganzen Bildschirm.
//
// Darüber schweben (wie bei Google Maps):
//   - das Suchfeld mit Filter-Chips (Kategorien, „Zu verschenken“)
//   - die Ergebnisliste: auf großen Bildschirmen links als Seitenleiste,
//     auf dem Handy unten als Blatt, das man hochziehen kann ("Bottom Sheet")
// Die Liste füllt public/map.js mit Inhalt.
export function mapPage() {
  return html`
  <div class="map-app">
    <form class="search" id="filters" role="search" onsubmit="return false">
      <input type="search" name="q" class="search-input" placeholder="Angebote suchen, z. B. Äpfel" aria-label="Angebote suchen" maxlength="100">
      <div class="chips" aria-label="Filter">
        <label class="chip"><input type="checkbox" name="free"> Zu verschenken</label>
        ${categories.map(
          (c) => html`<label class="chip"><input type="radio" name="category" value="${c.key}"> ${c.label}</label>`,
        )}
      </div>
    </form>
    <aside class="side-panel" id="panel" data-sheet="peek">
      <button type="button" class="sheet-handle" id="sheet-handle" aria-label="Liste größer oder kleiner ziehen"></button>
      <div class="panel-head">
        <!-- Die beiden Knöpfe erscheinen nur in der Anbieter-Ansicht -->
        <button type="button" class="link" id="close-provider" hidden>← Alle im Kartenausschnitt</button>
        <p class="panel-heading" id="panel-heading"></p>
        <a class="button small" id="provider-page" hidden>Zur Anbieterseite →</a>
      </div>
      <div id="list" class="offer-list" aria-live="polite"></div>
    </aside>
    <div id="map" class="map-full" ${mapAttributes()}></div>
  </div>
  <script src="/static/map.js"></script>`;
}

export function offerDetail(offer: Offer, isOwner: boolean, isLoggedIn: boolean) {
  const quantity = formatQuantity(offer);
  return html`
  <article class="offer-detail">
    <a class="offer-provider" href="/${offer.username}">
      ${offer.avatar_path
        ? html`<img class="avatar small" src="${uploadUrl(offer.avatar_path)}" alt="">`
        : html`<span class="avatar small initial" aria-hidden="true">${offer.display_name.charAt(0).toUpperCase()}</span>`}
      ${offer.display_name}
    </a>
    <img class="offer-image ${offer.image_path ? '' : 'placeholder'}" src="${imageUrl(offer)}" alt="" style="background:${categoryColor(offer.category)}">
    <p class="category">${categoryLabel(offer.category)}</p>
    <h1>${offer.title}</h1>
    <p class="price">${formatPrice(offer)}${quantity ? html` · ${quantity}` : ''}</p>
    <p class="remaining ${offer.is_active ? '' : 'inactive'}">${formatRemaining(offer)} (bis ${formatDate(offer.ends_at)})</p>

    ${offer.description ? html`<div class="description">${offer.description}</div>` : ''}

    <dl>
      <dt>Abholort</dt>
      <dd>${offer.place_name || 'ohne Ortsangabe'}
        ${offer.location_is_exact_public ? '' : html`<br><small>Ungefährer Ort. Die genaue Adresse gibt es nach Absprache.</small>`}
      </dd>
      ${offer.pickup_info ? html`<dt>Abholzeiten</dt><dd>${offer.pickup_info}</dd>` : ''}
      <dt>Alle Angebote von</dt>
      <dd><a href="/${offer.username}">${offer.display_name}</a></dd>
    </dl>

    <div id="map" class="map small" ${mapAttributes()}
      data-offer-lat="${offer.lat}" data-offer-lon="${offer.lon}"
      data-exact="${offer.location_is_exact_public ? 'yes' : 'no'}"></div>

    ${isOwner
      ? html`<p class="actions"><a class="button" href="/angebote/${offer.id}/bearbeiten">Bearbeiten</a>
              <a href="/uebersicht">Zu meinen Angeboten</a></p>`
      : isLoggedIn
        ? requestForm(`/angebote/${offer.id}/anfragen`)
        : html`<p><a class="button" href="/anmelden">Zum Anfragen anmelden</a></p>`}
  </article>
  <script src="/static/offer-map.js"></script>`;
}

// Werte, mit denen das Formular vorausgefüllt wird (leer, beim Bearbeiten oder nach einem Fehler)
export type OfferFormValues = Record<string, string>;

export function offerForm(options: {
  action: string;
  values: OfferFormValues;
  errors: string[];
  isEdit: boolean;
  currentImage?: string | null; // beim Bearbeiten: das schon hochgeladene Foto
}) {
  const { action, values, errors, isEdit, currentImage } = options;
  const v = (name: string) => values[name] ?? '';
  const checked = (name: string) => (values[name] === 'on' ? 'checked' : '');
  const selected = (name: string, value: string) => (values[name] === value ? 'selected' : '');

  return html`
  <h1>${isEdit ? 'Angebot bearbeiten' : 'Angebot einstellen'}</h1>
  ${errorList(errors)}
  <form method="post" action="${action}" class="offer-form" enctype="multipart/form-data">
    <label>Was bietest du an?
      <input name="title" required minlength="3" maxlength="120" value="${v('title')}" placeholder="z. B. Zucchini aus dem Garten">
    </label>

    <label>Kategorie
      <select name="category" id="category" required>
        <option value="">Bitte wählen</option>
        ${categories.map(
          (c) => html`<option value="${c.key}" data-days="${c.defaultDays}" ${selected('category', c.key)}>${c.label}</option>`,
        )}
      </select>
    </label>

    <label>Beschreibung (freiwillig)
      <textarea name="description" rows="4" maxlength="2000">${v('description')}</textarea>
    </label>

    <fieldset>
      <legend>Foto (freiwillig)</legend>
      ${currentImage
        ? html`<div class="image-choice">
            <img src="${uploadUrl(currentImage)}" alt="Aktuelles Foto">
            <label class="check"><input type="checkbox" name="remove_image"> Foto entfernen</label>
          </div>`
        : ''}
      <label>${currentImage ? 'Neues Foto' : 'Foto'} (JPEG, PNG oder WebP, höchstens 5 MB)
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp">
      </label>
      <p class="hint">Ohne Foto zeigt die Seite ein Platzhalterbild in der Farbe der Kategorie.</p>
    </fieldset>

    <fieldset class="row">
      <legend>Menge (freiwillig)</legend>
      <input name="quantity" inputmode="decimal" value="${v('quantity')}" placeholder="z. B. 8" aria-label="Menge">
      <select name="unit" aria-label="Einheit">
        ${UNITS.map((u) => html`<option ${selected('unit', u)}>${u}</option>`)}
      </select>
    </fieldset>

    <fieldset>
      <legend>Preis</legend>
      <label class="check"><input type="radio" name="price_type" value="vb" ${v('price_type') === 'vb' || !v('price_type') ? 'checked' : ''}> Verhandlungsbasis (VB)</label>
      <label class="check"><input type="radio" name="price_type" value="fixed" ${v('price_type') === 'fixed' ? 'checked' : ''}> Fester Preis</label>
      <label class="check"><input type="radio" name="price_type" value="free" ${v('price_type') === 'free' ? 'checked' : ''}> Zu verschenken</label>
      <div class="row">
        <input name="price" inputmode="decimal" value="${v('price')}" placeholder="Preis in Euro, z. B. 2,50" aria-label="Preis in Euro">
        <label class="check"><input type="checkbox" name="price_per_unit" ${checked('price_per_unit')}> pro Einheit</label>
      </div>
    </fieldset>

    <fieldset>
      <legend>Abholort</legend>
      <p class="hint">Vorausgefüllt ist dein Standort aus dem Profil. Zum Ändern auf die Karte tippen.
        Öffentlich gezeigt wird nur ein Umkreis von etwa 400 m, nicht der genaue Punkt.</p>
      <div id="pick-map" class="map small" ${mapAttributes()}></div>
      <input type="hidden" name="lat" id="lat" value="${v('lat')}">
      <input type="hidden" name="lon" id="lon" value="${v('lon')}">
      <label>Ortsbezeichnung (freiwillig)
        <input name="place_name" maxlength="100" value="${v('place_name')}" placeholder="z. B. Dorf A, Nordrand">
      </label>
      <label class="check"><input type="checkbox" name="exact_public" ${checked('exact_public')}>
        Genauen Ort öffentlich zeigen (z. B. für Hofladen oder Marktstand)</label>
      <label>Abholzeiten (freiwillig)
        <input name="pickup_info" maxlength="300" value="${v('pickup_info')}" placeholder="z. B. Sa 9–12 Uhr am Gartentor">
      </label>
    </fieldset>

    <fieldset>
      <legend>Laufzeit</legend>
      ${isEdit
        ? html`<p class="hint">Verlängern kannst du unter „Mein Profil“.</p>
               <input type="hidden" name="duration_days" value="7">`
        : html`<label>Wie lange soll das Angebot gelten?
            <select name="duration_days" id="duration_days">
              ${DURATIONS.map((d) => html`<option value="${d}" ${selected('duration_days', String(d))}>${d} Tage</option>`)}
            </select>
          </label>`}
      <label class="check"><input type="checkbox" name="ask_before_expiry" ${checked('ask_before_expiry')}>
        Kurz vor Ablauf fragen, ob ich verlängern möchte</label>
    </fieldset>

    <button type="submit" class="button">${isEdit ? 'Speichern' : 'Veröffentlichen'}</button>
  </form>
  <script src="/static/pick-location.js"></script>`;
}

// Liste der eigenen Angebote mit Knöpfen zum Verwalten (für die Übersicht)
export function myOffersList(offers: Offer[]) {
  if (offers.length === 0) {
    return html`<p>Du hast noch nichts eingestellt. <a href="/angebote/neu">Jetzt ein Angebot einstellen</a>.</p>`;
  }

  return html`
  <ul class="my-offers">
    ${offers.map(
      (offer) => html`
      <li class="${offer.is_active ? '' : 'inactive'}">
        <a href="${offerUrl(offer)}"><strong>${offer.title}</strong></a>
        <span>${formatRemaining(offer)}</span>
        ${needsExtensionPrompt(offer)
          ? html`<p class="prompt">Dein Angebot läuft bald ab. Möchtest du es verlängern?</p>`
          : ''}
        <div class="actions">
          <form method="post" action="/angebote/${offer.id}/verlaengern" class="inline">
            <select name="days" aria-label="Verlängern um">
              ${DURATIONS.map((d) => html`<option value="${d}">${d} Tage</option>`)}
            </select>
            <button type="submit">Verlängern</button>
          </form>
          ${offer.status === 'active'
            ? html`<form method="post" action="/angebote/${offer.id}/vergeben" class="inline">
                     <button type="submit">Als vergeben markieren</button>
                   </form>`
            : ''}
          <a href="/angebote/${offer.id}/bearbeiten">Bearbeiten</a>
          <form method="post" action="/angebote/${offer.id}/loeschen" class="inline"
                onsubmit="return confirm('Angebot wirklich löschen?')">
            <button type="submit" class="link danger">Löschen</button>
          </form>
        </div>
      </li>`,
    )}
  </ul>`;
}
