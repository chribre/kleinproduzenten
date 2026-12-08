// Startseite: Karte über den ganzen Bildschirm mit Seitenleiste.
//
// Die Seitenleiste hat drei Ansichten ("Modi"):
//   area      alle Angebote im sichtbaren Kartenausschnitt (Standard)
//   group     alle Angebote einer Gruppe (kommt später, Schaltfläche ist schon da)
//   provider  alle Angebote eines Anbieters (z. B. nach Klick auf "von Gartenhof Müller")
//
// Die Karte zeigt die Angebote je nach Zoomstufe unterschiedlich:
//   weit weg   farbige Kreise; viele nahe Angebote werden zu einem Kreis mit Zahl zusammengefasst
//   nah dran   ab DETAIL_ZOOM ein Punkt pro Ort mit einer kleinen Liste der Angebote darunter

const DETAIL_ZOOM = 14;

const mapElement = document.getElementById('map');
const listElement = document.getElementById('list');
const headingElement = document.getElementById('panel-heading');
const filterForm = document.getElementById('filters');
const providerTab = document.getElementById('provider-tab');
const tabs = document.querySelectorAll('.panel-tabs .tab');

// Was gerade angezeigt wird
const state = {
  mode: 'area',
  provider: null, // { username, displayName } im Modus provider
  features: [], // zuletzt geladene Angebote
  detailMarkers: [], // Ort-Markierungen mit Liste (nur nah dran)
  fitted: false, // wurde die Karte schon auf die Angebote des Anbieters ausgerichtet?
};

// Wurde die Seite mit ?anbieter=… aufgerufen (Link von einer Angebotsseite)?
const startProvider = new URLSearchParams(location.search).get('anbieter');
if (startProvider) {
  state.mode = 'provider';
  state.provider = { username: startProvider, displayName: startProvider };
}

// ---------- Karte anlegen ----------

const map = new maplibregl.Map({
  container: mapElement,
  style: mapElement.dataset.style,
  center: [Number(mapElement.dataset.lon), Number(mapElement.dataset.lat)],
  zoom: Number(mapElement.dataset.zoom),
});
map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), 'top-right');

map.on('load', () => {
  map.addSource('offers', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: DETAIL_ZOOM - 1, // ab DETAIL_ZOOM nicht mehr zusammenfassen
    clusterRadius: 40,
  });

  // Alle drei Ebenen nur unterhalb von DETAIL_ZOOM (maxzoom). Darüber übernehmen die Ort-Markierungen.
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'offers',
    maxzoom: DETAIL_ZOOM,
    filter: ['has', 'point_count'],
    paint: { 'circle-color': '#33691e', 'circle-radius': 18, 'circle-opacity': 0.85 },
  });
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'offers',
    maxzoom: DETAIL_ZOOM,
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13 },
    paint: { 'text-color': '#ffffff' },
  });
  map.addLayer({
    id: 'offer-points',
    type: 'circle',
    source: 'offers',
    maxzoom: DETAIL_ZOOM,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': ['get', 'color'],
      'circle-radius': 9,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  });

  // Klick auf einen zusammengefassten Kreis: hineinzoomen
  map.on('click', 'clusters', async (event) => {
    const feature = event.features[0];
    const zoom = await map.getSource('offers').getClusterExpansionZoom(feature.properties.cluster_id);
    map.easeTo({ center: feature.geometry.coordinates, zoom });
  });

  // Klick auf einen einzelnen Kreis: bis zur Detailansicht hineinzoomen
  map.on('click', 'offer-points', (event) => {
    map.easeTo({ center: event.features[0].geometry.coordinates, zoom: DETAIL_ZOOM + 1 });
  });

  for (const layer of ['clusters', 'offer-points']) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }

  showOnMap(state.features);
});

// Im Modus "Ausschnitt" bei jeder Kartenbewegung neu laden.
// In den anderen Modi bleiben die Angebote gleich, nur die Ort-Markierungen werden neu gezeichnet.
map.on('moveend', () => {
  if (state.mode === 'area') loadOffers();
  else renderDetailMarkers();
});

filterForm.addEventListener('change', loadOffers);

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    if (tab.dataset.mode === 'area') switchToArea();
    if (tab.dataset.mode === 'provider' && state.provider) switchToProvider(state.provider);
  });
}

// Sofort laden, auch wenn die Kartenkacheln noch fehlen (oder der Kartendienst nicht erreichbar ist)
updatePanelHeader();
loadOffers();

// ---------- Modi wechseln ----------

function switchToArea() {
  state.mode = 'area';
  history.replaceState(null, '', '/');
  updatePanelHeader();
  loadOffers();
}

function switchToProvider(provider) {
  state.mode = 'provider';
  state.provider = provider;
  history.replaceState(null, '', `/?anbieter=${encodeURIComponent(provider.username)}`);
  updatePanelHeader();
  loadOffers({ fitMap: true });
}

function updatePanelHeader() {
  for (const tab of tabs) {
    tab.classList.toggle('active', tab.dataset.mode === state.mode);
  }
  if (state.provider) {
    providerTab.hidden = false;
    providerTab.textContent = state.provider.displayName;
  }
  // Filter gelten nur für den Kartenausschnitt
  filterForm.hidden = state.mode !== 'area';
}

// ---------- Angebote laden ----------

async function loadOffers(options = {}) {
  const params = new URLSearchParams();

  if (state.mode === 'provider') {
    params.set('anbieter', state.provider.username);
  } else {
    const bounds = map.getBounds();
    params.set('bbox', [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].join(','));
    const filters = new FormData(filterForm);
    if (filters.get('category')) params.set('category', filters.get('category'));
    if (filters.get('free')) params.set('free', '1');
  }

  const response = await fetch(`/api/angebote?${params}`);
  if (!response.ok) return;
  const data = await response.json();
  state.features = data.features;

  // Beim Aufruf über einen Link kennen wir zuerst nur den Benutzernamen. Den Anzeigenamen liefert das erste Angebot.
  if (state.mode === 'provider' && data.features.length > 0) {
    state.provider.displayName = data.features[0].properties.displayName;
    updatePanelHeader();
  }

  renderList();
  showOnMap(state.features);

  if (options.fitMap) {
    fitMapTo(state.features, true);
  } else if (state.mode === 'provider' && startProvider && !state.fitted) {
    // Aufruf über einen Link: ohne Animation direkt an die richtige Stelle springen
    fitMapTo(state.features, false);
    state.fitted = true;
  }
}

function showOnMap(features) {
  const source = map.getSource('offers');
  if (source) source.setData({ type: 'FeatureCollection', features });
  renderDetailMarkers();
}

// Karte so verschieben, dass alle Angebote sichtbar sind
function fitMapTo(features, animate) {
  if (features.length === 0) return;
  // Die Karte kann erst ausgerichtet werden, wenn sie fertig geladen ist
  if (!map.isStyleLoaded()) {
    map.once('load', () => fitMapTo(features, animate));
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  for (const feature of features) bounds.extend(feature.geometry.coordinates);
  map.fitBounds(bounds, { padding: 80, maxZoom: DETAIL_ZOOM + 1, animate });
}

// ---------- Nah dran: ein Punkt pro Ort mit Liste darunter ----------

function renderDetailMarkers() {
  for (const marker of state.detailMarkers) marker.remove();
  state.detailMarkers = [];
  if (map.getZoom() < DETAIL_ZOOM) return;

  // Angebote, die auf dem Bildschirm nah beieinander liegen, zu einem Ort
  // zusammenfassen. Sonst würden sich ihre Listen überdecken. Wegen der
  // Vergröberung teilen sich ohnehin oft mehrere Angebote denselben Punkt.
  const places = [];
  for (const feature of state.features) {
    const point = map.project(feature.geometry.coordinates);
    const nearby = places.find((place) => distance(place.point, point) < GROUP_PIXELS);
    if (nearby) {
      nearby.features.push(feature);
    } else {
      places.push({ point, features: [feature] });
    }
  }

  for (const place of places) {
    const marker = new maplibregl.Marker({ element: placeMarker(place.features), anchor: 'top' })
      .setLngLat(place.features[0].geometry.coordinates)
      .addTo(map);
    state.detailMarkers.push(marker);
  }
}

const MAX_IN_MARKER = 3;
const GROUP_PIXELS = 120; // Orte, die näher als so viele Pixel liegen, teilen sich eine Liste

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function placeMarker(features) {
  const box = element('div', 'place-marker');
  const dot = element('span', 'place-dot');
  dot.style.background = features[0].properties.color;
  box.append(dot);

  const list = element('div', 'place-list');
  for (const feature of features.slice(0, MAX_IN_MARKER)) {
    const offer = feature.properties;
    const link = element('a', 'place-item');
    link.href = `/angebote/${offer.id}`;
    const thumb = element('img', 'thumb');
    thumb.src = offer.image;
    thumb.alt = '';
    thumb.style.background = offer.color;
    markPlaceholder(thumb, offer.image);
    const text = element('span', 'place-text');
    text.append(element('strong', '', offer.title), element('span', 'meta', offer.price));
    link.append(thumb, text);
    list.append(link);
  }
  if (features.length > MAX_IN_MARKER) {
    list.append(element('span', 'meta more', `+ ${features.length - MAX_IN_MARKER} weitere`));
  }
  box.append(list);
  return box;
}

// ---------- Seitenleiste ----------

// Wir bauen die Elemente mit textContent statt innerHTML,
// damit Text aus Angeboten nie als HTML ausgeführt wird.
function renderList() {
  const count = state.features.length;
  if (state.mode === 'provider') {
    headingElement.textContent = `${count} ${count === 1 ? 'Angebot' : 'Angebote'} von ${state.provider.displayName}`;
  } else {
    headingElement.textContent = `${count} ${count === 1 ? 'Angebot' : 'Angebote'} im Kartenausschnitt`;
  }

  listElement.replaceChildren();
  if (count === 0) {
    const text = state.mode === 'area'
      ? 'Hier gibt es gerade keine Angebote. Verschiebe die Karte oder zoome heraus.'
      : 'Keine aktiven Angebote.';
    listElement.append(element('p', 'empty', text));
    return;
  }
  for (const feature of state.features) {
    listElement.append(offerCard(feature));
  }
}

function offerCard(feature) {
  const offer = feature.properties;
  const card = element('article', 'offer-card');

  const image = element('img', 'card-image');
  image.src = offer.image;
  image.alt = '';
  image.style.background = offer.color;
  markPlaceholder(image, offer.image);

  const body = element('div', 'card-body');
  const title = element('a', 'card-title', offer.title);
  title.href = `/angebote/${offer.id}`;
  body.append(title);
  body.append(element('span', 'meta', [offer.categoryLabel, offer.quantity].filter(Boolean).join(' · ')));
  body.append(element('span', 'price', offer.price));
  body.append(element('span', 'meta', [offer.placeName, offer.remaining].filter(Boolean).join(' · ')));

  // "von …": zeigt alle Angebote dieses Anbieters
  if (state.mode !== 'provider') {
    const provider = element('button', 'link provider', `von ${offer.displayName}`);
    provider.type = 'button';
    provider.addEventListener('click', () =>
      switchToProvider({ username: offer.username, displayName: offer.displayName }),
    );
    body.append(provider);
  }

  // Klick auf das Bild: Karte zum Angebot bewegen
  image.addEventListener('click', () => {
    map.easeTo({ center: feature.geometry.coordinates, zoom: Math.max(map.getZoom(), DETAIL_ZOOM + 1) });
  });

  card.append(image, body);
  return card;
}

// Das Platzhalterbild ganz zeigen (nicht beschneiden), echte Fotos füllen das Feld.
function markPlaceholder(img, src) {
  if (src.endsWith('/placeholder.svg')) img.classList.add('placeholder');
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}
