// Season bar: the year as 12 month cells, in-season months coloured,
// a small triangle with a dotted line marks today.
// public/map.js draws the same bar in the side panel (seasonBar()).

import { html } from 'hono/html';
import { seasonText, yearPosition } from '../products/season.ts';

const LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

// No bar for products without season (empty = all year: nothing to show)
export function seasonBar(productName: string | null, months: number[] | null, now: Date = new Date()) {
  if (!productName || !months || months.length === 0) return '';
  const today = (yearPosition(now) * 100).toFixed(1);
  return html`<div class="season-bar" role="img" aria-label="Saison ${productName}: ${seasonText(months)}">
    <div class="season-title">Saison ${productName}: ${seasonText(months)}</div>
    <div class="season-track">
      ${LETTERS.map((letter, i) => html`<span class="${months.includes(i + 1) ? 'in' : ''}">${letter}</span>`)}
      <i class="season-today" style="left:${today}%" title="heute"></i>
    </div>
  </div>`;
}
