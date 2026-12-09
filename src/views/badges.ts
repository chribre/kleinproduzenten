// Auszeichnungen als kleine Abzeichen anzeigen und im Formular auswählen.

import { html } from 'hono/html';
import type { Badge, BadgeLabel } from '../badges/repository.ts';
import { uploadUrl } from '../uploads.ts';

// Abzeichen nebeneinander, z. B. [Öko-zertifiziert] [Naturnaher Garten].
// Hat eine Auszeichnung ein Bild (Logo eines Gütesiegels), steht es vor dem Namen.
// small: kleinere Variante für Kacheln
export function badgeList(badges: BadgeLabel[], small = false) {
  if (badges.length === 0) return '';
  return html`<ul class="badges ${small ? 'small' : ''}" aria-label="Auszeichnungen">${badges.map(
    (badge) => {
      const logo = badge.image ? html`<img src="${uploadUrl(badge.image)}" alt="">` : '';
      // ✓ = von der Moderation geprüft
      return badge.verified
        ? html`<li class="verified" title="Von der Moderation geprüft">${logo}${badge.name} ✓</li>`
        : html`<li>${logo}${badge.name}</li>`;
    },
  )}</ul>`;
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
        ${badge.image_path ? html`<img class="badge-logo" src="${uploadUrl(badge.image_path)}" alt="">` : ''}${badge.name}${badge.description ? html` <span class="hint">– ${badge.description}</span>` : ''}
      </label>`,
    )}
  </fieldset>`;
}
