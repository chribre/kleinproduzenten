// Auszeichnungen als kleine Abzeichen anzeigen und im Formular auswählen.

import { html } from 'hono/html';
import type { Badge } from '../badges/repository.ts';

// Abzeichen nebeneinander, z. B. [Öko-zertifiziert] [Naturnaher Garten]
export function badgeList(names: string[]) {
  if (names.length === 0) return '';
  return html`<ul class="badges" aria-label="Auszeichnungen">${names.map((name) => html`<li>${name}</li>`)}</ul>`;
}

// Häkchen für alle Auszeichnungen, die die Instanz kennt
export function badgeCheckboxes(all: Badge[], selected: number[]) {
  if (all.length === 0) return '';
  return html`
  <fieldset>
    <legend>Auszeichnungen</legend>
    <p class="hint">Selbstauskunft: Bitte nur wählen, was wirklich zutrifft. Falsche Angaben können gemeldet werden.</p>
    ${all.map(
      (badge) => html`<label class="check">
        <input type="checkbox" name="badge" value="${badge.id}" ${selected.includes(badge.id) ? 'checked' : ''}>
        ${badge.name}${badge.description ? html` <span class="hint">– ${badge.description}</span>` : ''}
      </label>`,
    )}
  </fieldset>`;
}
