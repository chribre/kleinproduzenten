// Startseite: Karte über den ganzen Bildschirm mit Seitenleiste.
//
// Die Seitenleiste hat drei Ansichten ("Modi"):
//   area      alle Angebote im sichtbaren Kartenausschnitt (Standard)
//   group     alle Angebote einer Gruppe (kommt später, Schaltfläche ist schon da)
//   provider  alle Angebote eines Anbieters (z. B. nach Klick auf "von Gartenhof Müller")
//
// Die Karte zeigt die Angebote je nachdem, wie viel Platz ist:
//   weit weg    farbige Kreise; viele nahe Angebote werden zu einem Kreis mit Zahl zusammengefasst
//   mittel      ab LABEL_ZOOM, wenn nur wenige Orte im Bild sind: Punkt mit Titel und Preis darunter
//   nah dran    ab DETAIL_ZOOM: Punkt mit einer kleinen Liste samt Bildern darunter

const LABEL_ZOOM = 11;
const DETAIL_ZOOM = 14;
const MAX_LABELED_PLACES = 15; // mehr Orte mit Beschriftung würden die Karte zudecken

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
  selectedId: null, // ausgewähltes Angebot (in der Seitenleiste aufgeklappt)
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

// Auf großen Bildschirmen schwebt die Seitenleiste links über der Karte.
// Mit diesem Innenabstand rechnet die Karte beim Zentrieren und Einpassen den
// verdeckten Teil heraus, sonst landen Angebote hinter der Seitenleiste.
const floatingPanel = window.matchMedia('(min-width: 761px)');
function updateMapPadding() {
  map.setPadding({ left: floatingPanel.matches ? 400 : 0, top: 0, right: 0, bottom: 0 });
}
updateMapPadding();
floatingPanel.addEventListener('change', updateMapPadding);

map.on('load', () => {
  map.addSource('offers', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: DETAIL_ZOOM - 1, // ab DETAIL_ZOOM nicht mehr zusammenfassen
    clusterRadius: 40,
  });

  // Diese drei Ebenen (Kreise) werden ausgeblendet, sobald die beschrifteten Ort-Markierungen übernehmen.
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'offers',
    filter: ['has', 'point_count'],
    paint: { 'circle-color': '#33691e', 'circle-radius': 18, 'circle-opacity': 0.85 },
  });
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'offers',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13 },
    paint: { 'text-color': '#ffffff' },
  });
  map.addLayer({
    id: 'offer-points',
    type: 'circle',
    source: 'offers',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': ['get', 'color'],
      'circle-radius': 9,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  });

  // Klick auf einen zusammengefassten Kreis: so weit hineinzoomen,
  // dass alle darin enthaltenen Angebote nebeneinander zu sehen sind
  map.on('click', 'clusters', async (event) => {
    const cluster = event.features[0];
    const leaves = await map.getSource('offers').getClusterLeaves(cluster.properties.cluster_id, Infinity);
    fitMapTo(leaves, true);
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
  else renderPlaceMarkers();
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
  renderPlaceMarkers();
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
  map.fitBounds(bounds, { padding: 100, maxZoom: DETAIL_ZOOM + 1, animate });
}

// ---------- Beschriftete Orte: Punkt mit Angeboten darunter ----------

const CIRCLE_LAYERS = ['clusters', 'cluster-count', 'offer-points'];

function renderPlaceMarkers() {
  for (const marker of state.detailMarkers) marker.remove();
  state.detailMarkers = [];

  // Angebote, die auf dem Bildschirm nah beieinander liegen, zu einem Ort
  // zusammenfassen. Sonst würden sich ihre Beschriftungen überdecken. Wegen der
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

  // Ist genug Platz für Beschriftungen?
  const zoom = map.getZoom();
  const detailed = zoom >= DETAIL_ZOOM;
  const labeled = detailed || (zoom >= LABEL_ZOOM && places.length <= MAX_LABELED_PLACES);

  // Entweder die Kreise oder die beschrifteten Orte zeigen, nie beides
  for (const layer of CIRCLE_LAYERS) {
    if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', labeled ? 'none' : 'visible');
  }
  if (!labeled) return;

  for (const place of places) {
    const marker = new maplibregl.Marker({ element: placeMarker(place.features, detailed), anchor: 'top' })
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

// detailed = true: mit Vorschaubild, sonst nur Titel und Preis (kompakt)
function placeMarker(features, detailed) {
  const box = element('div', 'place-marker');
  const dot = element('span', 'place-dot');
  dot.style.background = features[0].properties.color;
  box.append(dot);

  const list = element('div', detailed ? 'place-list' : 'place-list compact');
  const shown = detailed ? MAX_IN_MARKER : 2;
  for (const feature of features.slice(0, shown)) {
    const offer = feature.properties;
    const link = element('a', 'place-item');
    link.href = `/${offer.username}/${offer.id}`;
    // Klick zeigt die Details in der Seitenleiste, statt die Seite zu wechseln
    link.addEventListener('click', (event) => {
      event.preventDefault();
      selectOffer(offer.id);
    });
    if (detailed) {
      const thumb = element('img', 'thumb');
      thumb.src = offer.image;
      thumb.alt = '';
      thumb.style.background = offer.color;
      markPlaceholder(thumb, offer.image);
      link.append(thumb);
    }
    const text = element('span', 'place-text');
    text.append(element('strong', '', offer.title), element('span', 'meta', offer.price));
    link.append(text);
    list.append(link);
  }
  if (features.length > shown) {
    list.append(element('span', 'meta more', `+ ${features.length - shown} weitere`));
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

  // Das ausgewählte Angebot in den sichtbaren Bereich der Liste holen
  const selected = listElement.querySelector('.offer-card.selected');
  if (selected) selected.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// Angebot auswählen (oder wieder zuklappen, wenn es schon ausgewählt ist)
function selectOffer(id) {
  state.selectedId = state.selectedId === id ? null : id;
  renderList();
}

function offerCard(feature) {
  const offer = feature.properties;
  const isSelected = offer.id === state.selectedId;
  const card = element('article', isSelected ? 'offer-card selected' : 'offer-card');

  const image = element('img', 'card-image');
  image.src = offer.image;
  image.alt = '';
  image.style.background = offer.color;
  markPlaceholder(image, offer.image);

  const body = element('div', 'card-body');
  // Der Titel ist ein Knopf: Klick klappt die Details auf oder zu
  const title = element('button', 'card-title', offer.title);
  title.type = 'button';
  title.setAttribute('aria-expanded', String(isSelected));
  title.addEventListener('click', () => selectOffer(offer.id));
  body.append(title);
  body.append(element('span', 'meta', [offer.categoryLabel, offer.quantity].filter(Boolean).join(' · ')));
  body.append(element('span', 'price', offer.price));
  body.append(element('span', 'meta', [offer.placeName, offer.remaining].filter(Boolean).join(' · ')));

  if (isSelected) {
    body.append(offerDetails(feature));
  } else if (state.mode !== 'provider') {
    body.append(providerButton(offer, `von ${offer.displayName}`));
  }

  // Klick auf das Bild: auswählen
  image.addEventListener('click', () => selectOffer(offer.id));

  card.append(image, body);
  return card;
}

// Aufgeklappte Details: Anbieter, Beschreibung, Abholzeit, Links
function offerDetails(feature) {
  const offer = feature.properties;
  const details = element('div', 'card-details');

  const facts = element('dl');
  // Anbieter als Link zur Anbieterseite
  const providerLink = element('a', '', offer.displayName);
  providerLink.href = `/${offer.username}`;
  const providerValue = element('dd');
  providerValue.append(providerLink);
  facts.append(element('dt', '', 'Anbieter'), providerValue);
  addFact(facts, 'Menge', offer.quantity);
  addFact(facts, 'Abholung', offer.pickupInfo);
  addFact(facts, 'Ort', offer.exact ? `${offer.placeName} (genauer Ort)` : `${offer.placeName || 'ohne Angabe'} (ungefähr)`);
  details.append(facts);

  if (offer.description) details.append(element('p', 'description', offer.description));

  const actions = element('div', 'card-actions');
  const page = element('a', 'button small', 'Zum Angebot');
  page.href = `/${offer.username}/${offer.id}`;
  const show = element('button', 'link', 'Auf der Karte zeigen');
  show.type = 'button';
  show.addEventListener('click', () => {
    map.easeTo({ center: feature.geometry.coordinates, zoom: Math.max(map.getZoom(), DETAIL_ZOOM) });
  });
  actions.append(page, show);
  if (state.mode !== 'provider') actions.append(providerButton(offer, 'Alle von diesem Anbieter'));
  details.append(actions);
  return details;
}

function addFact(list, label, value) {
  if (!value) return;
  list.append(element('dt', '', label), element('dd', '', value));
}

// Knopf, der alle Angebote dieses Anbieters zeigt
function providerButton(offer, text) {
  const button = element('button', 'link provider', text);
  button.type = 'button';
  button.addEventListener('click', () =>
    switchToProvider({ username: offer.username, displayName: offer.displayName }),
  );
  return button;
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
