// HTML of the product list in the instance settings (/admin/produkte).
// Products are suggested in the offer form and give offers a season bar.

import { html } from 'hono/html';
import { asset } from './asset.ts';
import { PAGE_SIZE, searchField } from './paged.ts';
import { errorList } from './layout.ts';
import { categories, findCategory } from '../offers/categories.ts';
import { MONTHS } from '../offers/validation.ts';
import { seasonText } from '../products/season.ts';
import type { Product, ProductInput } from '../products/repository.ts';

export function productListPage(products: Product[], form: { values: ProductInput; errors: string[] }) {
  return html`
  <h1>Produkte</h1>
  <p class="hint"><a href="/admin">Zurück zu den Instanz-Einstellungen</a></p>
  <p class="hint">Beim Einstellen eines Angebots schlägt das Titelfeld diese Produkte vor.
    Wer eins wählt, bekommt Kategorie und Saison vorausgefüllt, und das Angebot zeigt einen Saisonbalken.
    Der Titel bleibt frei. Ohne Saisonmonate gilt ein Produkt als ganzjährig (kein Balken).</p>

  <h2>Neues Produkt</h2>
  ${productForm('/admin/produkte', form.values, form.errors, 'Hinzufügen')}

  <h2>Alle Produkte (${products.length})</h2>
  ${searchField('produkt-tabelle', products.length, 'Produkt suchen …')}
  <table class="accounts" id="produkt-tabelle" data-page="${PAGE_SIZE}">
    <thead><tr><th>Name</th><th>Andere Namen</th><th>Kategorie</th><th>Saison</th><th></th></tr></thead>
    <tbody>
      ${products.map(
        (p) => html`<tr>
          <td>${p.name}</td>
          <td class="meta">${p.synonyms}</td>
          <td>${findCategory(p.category)?.label ?? p.category}</td>
          <td>${seasonText(p.months)}</td>
          <td><a href="/admin/produkte/${p.id}">Bearbeiten</a></td>
        </tr>`,
      )}
    </tbody>
  </table>
  <script src="${asset('table-filter.js')}"></script>`;
}

export function productEditPage(product: Product, values: ProductInput, errors: string[]) {
  return html`
  <h1>${product.name} bearbeiten</h1>
  <p class="hint"><a href="/admin/produkte">Zurück zur Produktliste</a></p>
  ${productForm(`/admin/produkte/${product.id}`, values, errors, 'Speichern')}
  <form method="post" action="/admin/produkte/${product.id}/loeschen"
    onsubmit="return confirm('Produkt löschen? Angebote behalten ihren Titel, verlieren aber den Saisonbalken.')">
    <button type="submit" class="link danger">Produkt löschen</button>
  </form>`;
}

function productForm(action: string, values: ProductInput, errors: string[], submit: string) {
  return html`
  ${errorList(errors)}
  <form method="post" action="${action}" class="offer-form">
    <label>Name <input name="name" required minlength="2" maxlength="60" value="${values.name}" placeholder="z. B. Möhre"></label>
    <label>Andere Namen, mit Komma getrennt (freiwillig)
      <input name="synonyms" maxlength="300" value="${values.synonyms}" placeholder="z. B. Karotte, Mohrrübe"></label>
    <label>Kategorie
      <select name="category" required>
        <option value="">Bitte wählen</option>
        ${categories.map((c) => html`<option value="${c.key}" ${values.category === c.key ? 'selected' : ''}>${c.label}</option>`)}
      </select>
    </label>
    <fieldset>
      <legend>Saison (Monate ankreuzen; auch zwei Zeiträume, z. B. Spinat im Frühjahr und Herbst)</legend>
      <div class="month-choice">
        ${MONTHS.map((m, i) => html`<label class="check"><input type="checkbox" name="month" value="${i + 1}" ${values.months.includes(i + 1) ? 'checked' : ''}> ${m}</label>`)}
      </div>
    </fieldset>
    <button type="submit" class="button">${submit}</button>
  </form>`;
}
