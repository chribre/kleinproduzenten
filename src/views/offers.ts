// HTML for offers: map page, detail page, form.

import { badgeList } from './badges.ts';
import { asset } from './asset.ts';
import { seasonBar } from './season.ts';
import type { Product } from '../products/repository.ts';
import { html } from 'hono/html';
import { mapCredit } from './map-credit.ts';
import { config } from '../config.ts';
import { categories, categoryIconUrl } from '../offers/categories.ts';
import type { Offer } from '../offers/repository.ts';
import { DURATIONS, MONTHS, UNITS } from '../offers/validation.ts';
import {
  categoryColor,
  categoryLabel,
  formatDate,
  formatPrice,
  formatQuantity,
  formatRemaining,
  imageUrl,
  offerUrl,
} from '../offers/format.ts';
import { errorList } from './layout.ts';
import { requestForm } from './messages.ts';
import { reportForm } from './report.ts';
import { uploadUrl } from '../uploads.ts';

// Map library MapLibre: served from our own server, not from a third-party
// CDN (privacy).
export const mapHead = html`
  <link rel="stylesheet" href="/vendor/maplibre-gl.css">
  <script src="/vendor/maplibre-gl.js"></script>`;

// Settings for the map script, as data attributes on the map element
function mapAttributes() {
  return html`data-style="${config.mapStyleUrl}" data-style-dark="${config.mapStyleDarkUrl}"
    data-lat="${config.mapCenter.lat}" data-lon="${config.mapCenter.lon}" data-zoom="${config.mapCenter.zoom}"`;
}

// Home page: full-screen map.
//
// Floating on top:
//   - the search field with the "Filter" chip: opens checkboxes for categories,
//     badge filter groups (e.g. "Bio") and "Zu verschenken" (free)
//   - the result list: a side panel on large screens, a bottom sheet that
//     can be pulled up on phones
// public/map.js fills the list.
// myGroups: the signed-in person's groups; with any, the panel gets the tabs "Alle" and "Gruppe"
export function mapPage(filterGroups: string[], myGroups: { id: number; name: string }[]) {
  return html`
  <div class="map-app">
    <form class="search" id="filters" role="search" onsubmit="return false">
      <input type="search" name="q" class="search-input" placeholder="Angebote suchen, z. B. Äpfel" aria-label="Angebote suchen" maxlength="100">
      <div class="chips" aria-label="Filter">
<!-- One "Filter" chip that opens a small panel with checkboxes (multiple choice) -->
        <details class="chip-menu" id="category-menu">
          <summary class="chip" id="category-summary">Filter ▾</summary>
          <div class="chip-panel">
            ${categories.map(
              (c) => html`<label class="check category-choice" style="--color:${c.color}"><input type="checkbox" name="category" value="${c.key}"> ${c.label}</label>`,
            )}
            <hr>
            ${filterGroups.map(
              (group) => html`<label class="check"><input type="checkbox" name="gruppe" value="${group}"> ${group}</label>`,
            )}
            <label class="check"><input type="checkbox" name="free"> Zu verschenken</label>
          </div>
        </details>
        <!-- For group members: chip "Gruppen" next to "Filter": "Alle" or one or more groups -->
        ${myGroups.length > 0
          ? html`<details class="chip-menu" id="group-menu">
              <summary class="chip" id="group-chip">Gruppen ▾</summary>
              <div class="chip-panel">
                <label class="check"><input type="checkbox" id="group-all" checked> Alle</label>
                ${myGroups.map((g) => html`<label class="check"><input type="checkbox" name="kreis" value="${g.id}"> ${g.name}</label>`)}
              </div>
            </details>`
          : ''}
      </div>
    </form>
    <!-- Round category buttons. map.js shows only those present in the map area. -->
    <div class="category-icons" id="category-icons" aria-label="Kategorien im Kartenausschnitt">
      ${categories.map(
        (c) => html`<button type="button" data-category="${c.key}" title="${c.label}" aria-label="${c.label}" aria-pressed="false" style="--color:${c.color}" hidden><img src="${categoryIconUrl(c.key)}" alt=""></button>`,
      )}
    </div>
    <aside class="side-panel" id="panel" data-sheet="peek">
      <button type="button" class="sheet-handle" id="sheet-handle" aria-label="Liste größer oder kleiner ziehen"></button>
      <div class="panel-head">
        <!-- Only in the provider view: back to all offers in the map area -->
        <button type="button" class="link" id="close-provider" hidden>← Alle im Kartenausschnitt</button>
        <p class="panel-heading" id="panel-heading"></p>
      </div>
      <div id="list" class="offer-list" aria-live="polite"></div>
    </aside>
    <div id="map" class="map-full" ${mapAttributes()}>${mapCredit()}</div>
  </div>
  <script src="${asset('map.js')}"></script>`;
}

export function offerDetail(offer: Offer, isOwner: boolean, isLoggedIn: boolean) {
  const quantity = formatQuantity(offer);
  return html`
  <article class="offer-detail">
    <!-- Above the image: the provider on the left, "report offer" on the right (form opens below) -->
    <div class="offer-top">
      <a class="offer-provider" href="/${offer.username}">
        ${offer.avatar_path
          ? html`<img class="avatar small" src="${uploadUrl(offer.avatar_path)}" alt="">`
          : html`<span class="avatar small initial" aria-hidden="true">${offer.display_name.charAt(0).toUpperCase()}</span>`}
        ${offer.display_name}
      </a>
      ${isLoggedIn && !isOwner ? reportForm({ name: 'offer_id', value: String(offer.id) }, 'Angebot') : ''}
    </div>
    <img class="offer-image ${offer.image_path ? '' : 'placeholder'}" src="${imageUrl(offer)}" alt="" style="background:${categoryColor(offer.category)}">
    <p class="category">${categoryLabel(offer.category)}</p>
    <h1>${offer.title}</h1>
    ${offer.group_name ? html`<p class="notice">Nur für die Gruppe „${offer.group_name}“ sichtbar.</p>` : ''}
    <p class="price">${formatPrice(offer)}${quantity ? html` · ${quantity}` : ''}</p>
    <p class="remaining ${offer.is_active ? '' : 'inactive'}">${formatRemaining(offer)}${offer.is_permanent ? '' : html` (bis ${formatDate(offer.ends_at)})`}</p>
    ${offer.hidden ? html`<p class="notice">Dieses Angebot wurde von den Admins ausgeblendet und ist für andere nicht sichtbar.</p>` : ''}

    ${offer.description ? html`<div class="description">${offer.description}</div>` : ''}
    ${seasonBar(offer.product_name, offer.season_months)}

    <dl>
      <dt>Abholort</dt>
      <dd>${offer.place_name || 'ohne Ortsangabe'}
        ${offer.location_is_exact_public ? '' : html`<br><small>Ungefährer Ort. Die genaue Adresse gibt es nach Absprache.</small>`}
      </dd>
      ${offer.pickup_info ? html`<dt>Abholzeiten</dt><dd>${offer.pickup_info}</dd>` : ''}
      <dt>Alle Angebote von</dt>
      <dd><a href="/${offer.username}">${offer.display_name}</a>${badgeList(offer.provider_badges)}</dd>
    </dl>

    ${isOwner
      ? html`<p class="actions"><a class="button" href="/angebote/${offer.id}/bearbeiten">Bearbeiten</a>
              <a href="/uebersicht">Zu meinen Angeboten</a></p>`
      : isLoggedIn
        ? html`<div id="anfragen">${requestForm(`/angebote/${offer.id}/anfragen`)}</div>`
        : html`<p id="anfragen"><a class="button" href="/anmelden">Zum Anfragen anmelden</a></p>`}

    <!-- Small, quiet map below the message form, as on the provider page -->
    <div id="map" class="map small mini" ${mapAttributes()}
      data-offer-lat="${offer.lat}" data-offer-lon="${offer.lon}"
      data-exact="${offer.location_is_exact_public ? 'yes' : 'no'}">${mapCredit()}</div>
  </article>
  <script src="${asset('offer-map.js')}"></script>`;
}

// Values that prefill the form (empty, when editing, or after an error)
export type OfferFormValues = Record<string, string>;

// All product names and other names, each only once, sorted
// Is one word the other plus a plural ending ("Erdbeeren" and "Erdbeere")?
// Same endings as product-pick.js accepts when recognising a title.
function isPluralOf(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long.startsWith(short) && /^(e|n|s|en|es|er)?$/.test(long.slice(short.length));
}

// Suggestion words: names first, then synonyms that are not just a plural of a word already listed
function suggestionWords(products: Product[]): string[] {
  const names = products.map((p) => p.name);
  const synonyms = products.flatMap((p) => p.synonyms.split(',').map((s) => s.trim())).filter(Boolean);
  const words: string[] = [];
  for (const word of [...names, ...synonyms]) {
    if (!words.some((w) => isPluralOf(w.toLowerCase(), word.toLowerCase()))) words.push(word);
  }
  return words.sort((a, b) => a.localeCompare(b, 'de'));
}

export function offerForm(options: {
  action: string;
  values: OfferFormValues;
  errors: string[];
  isEdit: boolean;
  currentImage?: string | null; // when editing: the photo already uploaded
  commercial: boolean; // commercial account? Otherwise some categories are disabled
  groups: { id: number; name: string }[]; // own groups: the offer can be for one of them only
  products: Product[]; // product list: suggestions for the title (product-pick.js)
}) {
  const { action, values, errors, isEdit, currentImage, commercial, groups, products } = options;
  const v = (name: string) => values[name] ?? '';
  const checked = (name: string) => (values[name] === 'on' ? 'checked' : '');
  const selected = (name: string, value: string) => (values[name] === value ? 'selected' : '');
  const permanent = values['duration_days'] === 'dauer';

  return html`
  <h1>${isEdit ? 'Angebot bearbeiten' : 'Angebot einstellen'}</h1>
  ${errorList(errors)}
  <form method="post" action="${action}" class="offer-form" enctype="multipart/form-data">
    <label>Was bietest du an?
      <input name="title" id="title" required minlength="3" maxlength="120" value="${v('title')}" placeholder="z. B. Zucchini aus dem Garten"
        list="produkte" autocomplete="off">
    </label>
    <!-- Suggestions while typing: product names and other names (synonyms), each once
         and without plural forms of the same word.
         No label text: Firefox would show the label instead of the value, so
         "Austernseitling" would appear as a second "Austernpilz". -->
    <datalist id="produkte">
      ${suggestionWords(products).map((word) => html`<option value="${word}"></option>`)}
    </datalist>
    <!-- Recognised product: product-pick.js fills product_id and shows its season.
         "0" = none (removed), empty = the server guesses from the title. -->
    <input type="hidden" name="product_id" id="product_id" value="${v('product_id')}"
      data-products="${JSON.stringify(products.map((p) => ({ id: p.id, name: p.name, synonyms: p.synonyms, category: p.category, months: p.months })))}">
    <p class="hint" id="product-info" hidden>
      <span id="product-text"></span>
      <button type="button" class="link" id="product-remove">entfernen</button>
    </p>
    <p class="notice" id="season-hint" hidden>
      <span id="season-hint-text"></span> Aus dem Lager, dem Glas oder dem Gewächshaus? Dann schreib das gern dazu.
      Mehr dazu in den <a href="/ueber">Hausregeln</a>.
    </p>

    <label>Kategorie
      <select name="category" id="category" required>
        <option value="">Bitte wählen</option>
        ${categories.map(
          (c) => c.commercialOnly && !commercial
            ? html`<option value="${c.key}" disabled>${c.label} (nur für gewerbliche Konten)</option>`
            : html`<option value="${c.key}" data-days="${c.defaultDays}" data-hint="${c.hint ?? ''}" ${selected('category', c.key)}>${c.label}</option>`,
        )}
      </select>
      <span class="hint" id="category-hint" hidden></span>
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
      <p class="hint">Vorausgefüllt ist dein Standort aus dem Profil. Zum Ändern auf die Karte tippen oder unten einen Ort suchen.
        Öffentlich gezeigt wird nur ein Umkreis von etwa 400 m, nicht der genaue Punkt.</p>
      <div id="pick-map" class="map small" ${mapAttributes()}>${mapCredit()}</div>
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

    ${groups.length > 0
      ? html`<label>Wer sieht das?
          <select name="sichtbarkeit">
            <option value="">Alle</option>
            ${groups.map((g) => html`<option value="${g.id}" ${selected('sichtbarkeit', String(g.id))}>Nur Gruppe „${g.name}“</option>`)}
          </select>
          <span class="hint">Angebote nur für eine Gruppe erscheinen nirgends öffentlich und gehen nicht an andere Instanzen.</span>
        </label>`
      : ''}

    <fieldset>
      <legend>Laufzeit</legend>
      ${isEdit
        ? html`<p class="hint">${permanent
              ? 'Dauerangebot: bleibt sichtbar, solange du es ab und zu bestätigst. Speichern zählt als Bestätigung.'
              : 'Verlängern kannst du unter „Meine Seite“.'}</p>
               <input type="hidden" name="duration_days" value="${permanent ? 'dauer' : '7'}">`
        : html`<label>Wie lange soll das Angebot gelten?
            <select name="duration_days" id="duration_days">
              ${DURATIONS.map((d) => html`<option value="${d}" ${selected('duration_days', String(d))}>${d} Tage</option>`)}
              <option value="dauer" ${selected('duration_days', 'dauer')}>Dauerangebot (gibt es immer wieder)</option>
            </select>
          </label>`}

      <!-- Permanent offers only: season. pick-location.js hides this part otherwise. -->
      <div id="permanent-options" ${permanent ? '' : 'hidden'}>
        <p class="hint">Ein Dauerangebot läuft nicht ab. Etwa alle zwei Monate fragt „Meine Seite“, ob es das noch gibt.
          Wenn du nicht antwortest, wird es nach drei Monaten ausgeblendet (nicht gelöscht).</p>
        <div class="season">
          <label>Saison von
            <select name="season_start">
              <option value="">ganzjährig</option>
              ${MONTHS.map((m, i) => html`<option value="${i + 1}" ${selected('season_start', String(i + 1))}>${m}</option>`)}
            </select>
          </label>
          <label>bis
            <select name="season_end">
              <option value="">ganzjährig</option>
              ${MONTHS.map((m, i) => html`<option value="${i + 1}" ${selected('season_end', String(i + 1))}>${m}</option>`)}
            </select>
          </label>
        </div>
      </div>

      <label class="check" id="ask-before-expiry" ${permanent ? 'hidden' : ''}>
        <input type="checkbox" name="ask_before_expiry" ${checked('ask_before_expiry')}>
        Kurz vor Ablauf fragen, ob ich verlängern möchte</label>
    </fieldset>

    <button type="submit" class="button">${isEdit ? 'Speichern' : 'Veröffentlichen'}</button>
  </form>
  <script src="${asset('pick-location.js')}"></script>
  <script src="${asset('product-pick.js')}"></script>`;
}
