// Badges as small pills, and their checkboxes in forms.

import { html } from 'hono/html';
import type { Badge, BadgeLabel } from '../badges/repository.ts';
import { uploadUrl } from '../uploads.ts';

// Pills side by side, e.g. [Öko-zertifiziert] [Naturnaher Garten].
// A badge with an image (seal logo) shows it before the name.
// small: smaller variant for tiles
export function badgeList(badges: BadgeLabel[], small = false) {
  if (badges.length === 0) return '';
  return html`<ul class="badges ${small ? 'small' : ''}" aria-label="Auszeichnungen">${badges.map(
    (badge) => {
      const logo = badge.image ? html`<img src="${uploadUrl(badge.image)}" alt="">` : '';
      // ✓ = verified by moderation
      return badge.verified
        ? html`<li class="verified" title="Von der Moderation geprüft">${logo}${badge.name} ✓</li>`
        : html`<li>${logo}${badge.name}</li>`;
    },
  )}</ul>`;
}

// Checkboxes for all badges of the instance
export function badgeCheckboxes(all: Badge[], selected: number[]) {
  if (all.length === 0) return '';
  return html`
  <fieldset>
    <legend>Auszeichnungen</legend>
    <p class="hint">Gelten für dein ganzes Konto und stehen bei all deinen Angeboten. Haken entfernen und speichern
      nimmt eine Auszeichnung wieder weg. Selbstauskunft: Bitte nur wählen, was wirklich zutrifft.</p>
    ${all.map(
      (badge) => html`<label class="check">
        <input type="checkbox" name="badge" value="${badge.id}" ${selected.includes(badge.id) ? 'checked' : ''}>
        ${badge.image_path ? html`<img class="badge-logo" src="${uploadUrl(badge.image_path)}" alt="">` : ''}${badge.name}${badge.description ? html` <span class="hint">– ${badge.description}</span>` : ''}
      </label>`,
    )}
  </fieldset>`;
}
