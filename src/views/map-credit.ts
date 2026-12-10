// Credits shown on every map, always visible (instead of MapLibre's ⓘ toggle).
// OpenStreetMap (ODbL) and OpenMapTiles require naming them; OpenFreeMap serves the tiles.
// If MAP_STYLE_URL points to other tiles, adjust this text.

import { html } from 'hono/html';

export function mapCredit() {
  return html`<p class="map-credit">Karte: <img src="/static/symbole/herz.svg" alt="mit Liebe zu" class="heart">
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> ·
    <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ·
    <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a></p>`;
}
