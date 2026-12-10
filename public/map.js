// Startseite: Karte über den ganzen Bildschirm mit Suchfeld und Ergebnisliste.
//
// Die Liste hat zwei Ansichten ("Modi"):
//   area      alle Angebote im sichtbaren Kartenausschnitt (Standard), mit Suche und Filtern
//   provider  alle Angebote eines Anbieters (z. B. nach Klick auf "von Gartenhof Müller")
//
// Auf dem Handy ist die Liste ein Blatt am unteren Rand ("Bottom Sheet") mit
// drei Höhen: peek (nur Überschrift), half (halber Bildschirm), full (ganz).
// Ziehen oder Tippen am Griff ändert die Höhe.
//
// Die Karte zeigt die Angebote je nachdem, wie viel Platz ist:
//   weit weg    farbige Kreise; viele nahe Angebote werden zu einem Kreis mit Zahl zusammengefasst
//   mittel      ab LABEL_ZOOM, wenn nur wenige Orte im Bild sind: Punkt mit Titel und Preis darunter
//   nah dran    ab DETAIL_ZOOM: Punkt mit einer kleinen Liste samt Bildern darunter

// Hauptfarbe aus dem Stylesheet (--green), damit „Eigenes CSS“ im Adminpanel auch die Karte umfärbt
const mainColor = getComputedStyle(document.documentElement).getPropertyValue('--green').trim() || '#33691e';
const LABEL_ZOOM = 11;
const DETAIL_ZOOM = 14;
const MAX_LABELED_PLACES = 15; // mehr Orte mit Beschriftung würden die Karte zudecken

const mapElement = document.getElementById('map');
const listElement = document.getElementById('list');
const headingElement = document.getElementById('panel-heading');
const filterForm = document.getElementById('filters');
const closeProviderButton = document.getElementById('close-provider');
const providerPageLink = document.getElementById('provider-page');
const panel = document.getElementById('panel');
const sheetHandle = document.getElementById('sheet-handle');

// Was gerade angezeigt wird
const state = {
  mode: 'area',
  provider: null, // { username, displayName } im Modus provider
  features: [], // zuletzt geladene Angebote
  detailMarkers: [], // Ort-Markierungen mit Liste (nur nah dran)
  selectedId: null, // ausgewähltes Angebot (in der Seitenleiste aufgeklappt)
  fitted: false, // wurde die Karte schon auf die Angebote des Anbieters ausgerichtet?
  providers: [], // Anbieter, deren Name zur Suche passt
  lastSearch: '', // zuletzt gesuchter Begriff (bei neuem Begriff wird die Karte auf die Treffer ausgerichtet)
};

// Ist gerade ein Suchbegriff eingegeben? Dann wird überall gesucht, nicht nur im Ausschnitt.
function searchTerm() {
  return state.mode === 'area' ? filterForm.elements.q.value.trim() : '';
}

// Wurde die Seite mit ?anbieter=… aufgerufen (Link von einer Angebotsseite)?
const startProvider = new URLSearchParams(location.search).get('anbieter');
if (startProvider) {
  state.mode = 'provider';
  state.provider = { username: startProvider, displayName: startProvider };
}

// ---------- Karte anlegen ----------

// Wo die Karte zuletzt stand, merkt sich der Browser für diesen Tab
// (sessionStorage). Wer z. B. zu den Nachrichten wechselt und zurückkommt,
// landet wieder am selben Ort statt am Startpunkt.
const savedView = JSON.parse(sessionStorage.getItem('kartenansicht') || 'null');

const map = new maplibregl.Map({
  container: mapElement,
  style: mapElement.dataset.style,
  center: savedView ? savedView.center : [Number(mapElement.dataset.lon), Number(mapElement.dataset.lat)],
  zoom: savedView ? savedView.zoom : Number(mapElement.dataset.zoom),
});
map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), 'top-right');

// Suchfeld und Liste liegen über der Karte. Mit diesem Innenabstand rechnet
// die Karte beim Zentrieren und Einpassen den verdeckten Teil heraus, sonst
// landen Angebote hinter der Liste oder dem Suchfeld.
//   großer Bildschirm: Liste links
//   Handy: Suchfeld oben, Listen-Blatt unten
const floatingPanel = window.matchMedia('(min-width: 761px)');
function updateMapPadding() {
  if (floatingPanel.matches) {
    map.setPadding({ left: 460, top: 60, right: 0, bottom: 0 });
  } else {
    map.setPadding({ left: 0, top: 160, right: 0, bottom: 90 });
  }
}
updateMapPadding();
floatingPanel.addEventListener('change', updateMapPadding);

let mapReady = false;
map.on('load', () => {
  mapReady = true;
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
    paint: { 'circle-color': mainColor, 'circle-radius': 18, 'circle-opacity': 0.85 },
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

  // Hervorhebung des ausgewählten Angebots: ein eigener, nicht zusammengefasster Punkt
  // über allen anderen. So ist er auch zu sehen, wenn das Angebot in einem Sammelkreis steckt.
  map.addSource('selected', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'selected-point',
    type: 'circle',
    source: 'selected',
    paint: {
      'circle-color': ['get', 'color'],
      'circle-radius': 12,
      'circle-stroke-width': 5,
      'circle-stroke-color': '#ffd600',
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
  const center = map.getCenter();
  sessionStorage.setItem('kartenansicht', JSON.stringify({ center: [center.lng, center.lat], zoom: map.getZoom() }));
  // Bei einer Suche bleiben die Treffer gleich, egal wohin man die Karte schiebt
  if (state.mode === 'area' && !searchTerm()) loadOffers();
  else renderPlaceMarkers();
});

// Suche und Filter. Sie gelten für den Kartenausschnitt; wer in der
// Anbieter-Ansicht filtert, kommt deshalb zurück zum Ausschnitt.
filterForm.addEventListener('change', filtersChanged);

// Beim Tippen erst suchen, wenn eine kurze Pause entsteht (nicht bei jedem Buchstaben)
let searchTimer = null;
filterForm.elements.q.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(filtersChanged, 350);
});

// Filter-Feld (Kategorien, Siegel-Gruppen, „Zu verschenken“): Chip wird grün, wenn etwas gewählt ist;
// Klick außerhalb schließt das Feld
const categoryMenu = document.getElementById('category-menu');
const categorySummary = document.getElementById('category-summary');

function updateCategoryLabel() {
  // Der Chip heißt immer „Filter“; ist etwas gewählt, wird er grün
  const anyChecked = categoryMenu.querySelector('input:checked') !== null;
  categorySummary.classList.toggle('active', anyChecked);
}
categoryMenu.addEventListener('change', () => {
  updateCategoryLabel();
  updateCategoryIcons();
});

// Runde Kategorie-Knöpfe: Ein Klick setzt oder entfernt das passende Häkchen im Filter-Feld.
// Sichtbar sind nur Kategorien, die es im Kartenausschnitt gibt (und gewählte, damit man sie abwählen kann).
const categoryIcons = document.getElementById('category-icons');
let presentCategories = [];

function categoryBox(key) {
  return categoryMenu.querySelector(`input[name="category"][value="${key}"]`);
}

function updateCategoryIcons() {
  for (const button of categoryIcons.querySelectorAll('button')) {
    const selected = categoryBox(button.dataset.category).checked;
    const present = presentCategories.includes(button.dataset.category);
    button.hidden = state.mode === 'provider' || !(present || selected);
    button.setAttribute('aria-pressed', String(selected));
  }
}

categoryIcons.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const box = categoryBox(button.dataset.category);
  box.checked = !box.checked;
  updateCategoryLabel();
  updateCategoryIcons();
  filtersChanged();
});
filterForm.addEventListener('reset', () => setTimeout(() => {
  updateCategoryLabel();
  updateCategoryIcons();
}));

// Klick außerhalb schließt das aufgeklappte Feld
document.addEventListener('click', (event) => {
  if (categoryMenu.open && !categoryMenu.contains(event.target)) categoryMenu.open = false;
});

function filtersChanged() {
  if (state.mode === 'provider') switchToArea();
  else loadOffers();
}

closeProviderButton.addEventListener('click', switchToArea);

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
  // Suche und Filter gelten nicht für die Anbieter-Ansicht, deshalb leeren
  filterForm.reset();
  state.mode = 'provider';
  state.provider = provider;
  history.replaceState(null, '', `/?anbieter=${encodeURIComponent(provider.username)}`);
  updatePanelHeader();
  loadOffers({ fitMap: true });
}

function updatePanelHeader() {
  // In der Anbieter-Ansicht gibt es einen Knopf zurück zum Kartenausschnitt
  // und einen Link zur Anbieterseite
  closeProviderButton.hidden = state.mode !== 'provider';
  providerPageLink.hidden = state.mode !== 'provider';
  if (state.provider) providerPageLink.href = `/${state.provider.username}`;
}

// ---------- Angebote laden ----------

async function loadOffers(options = {}) {
  const params = new URLSearchParams();

  if (state.mode === 'provider') {
    params.set('anbieter', state.provider.username);
  } else {
    const bounds = map.getBounds();
    // Mit Suchbegriff sucht der Server überall und ignoriert den Ausschnitt
    if (!searchTerm()) {
      params.set('bbox', [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].join(','));
    }
    const filters = new FormData(filterForm);
    const chosen = filters.getAll('category');
    if (chosen.length > 0) params.set('category', chosen.join(','));
    const groups = filters.getAll('gruppe');
    if (groups.length > 0) params.set('gruppe', groups.join(','));
    if (filters.get('free')) params.set('free', '1');
    const search = filters.get('q').trim();
    if (search) params.set('q', search);
  }

  const response = await fetch(`/api/angebote?${params}`);
  if (!response.ok) return;
  const data = await response.json();
  state.features = data.features;
  presentCategories = data.categories ?? [];
  state.providers = data.providers ?? [];
  updateCategoryIcons();

  // Beim Aufruf über einen Link kennen wir zuerst nur den Benutzernamen. Den Anzeigenamen liefert das erste Angebot.
  if (state.mode === 'provider' && data.features.length > 0) {
    state.provider.displayName = data.features[0].properties.displayName;
    updatePanelHeader();
  }

  renderList();
  showOnMap(state.features);

  // Neuer Suchbegriff: Karte auf alle Treffer ausrichten
  const search = searchTerm();
  if (search && search !== state.lastSearch) options.fitMap = true;
  state.lastSearch = search;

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
  highlightSelected();
}

// Das ausgewählte Angebot farbig hervorheben (gelber Ring)
function highlightSelected() {
  const selected = state.features.find((feature) => feature.properties.id === state.selectedId);
  const source = map.getSource('selected');
  if (source) source.setData({ type: 'FeatureCollection', features: selected ? [selected] : [] });
  return selected;
}

// Liegt das ausgewählte Angebot außerhalb des sichtbaren Ausschnitts, die Karte nur so weit
// herauszoomen, bis es mit drin ist. Kein Flug dorthin: der bisherige Ausschnitt bleibt sichtbar.
function bringIntoView(feature) {
  const padding = map.getPadding();
  const canvas = map.getCanvas();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  // Abstand zum Rand, damit der Punkt nicht an der Kante klebt. Unten mehr Platz,
  // weil dort beim Hineinzoomen die Beschriftung unter dem Punkt hängt.
  const margin = { top: 50, right: 60, bottom: 110, left: 60 };
  const point = map.project(feature.geometry.coordinates);
  const inside =
    point.x >= padding.left + margin.left && point.x <= width - padding.right - margin.right &&
    point.y >= padding.top + margin.top && point.y <= height - padding.bottom - margin.bottom;
  if (inside) return;

  // sichtbarer Bereich (ohne die von Liste und Suchfeld verdeckten Teile) plus der Punkt
  const bounds = new maplibregl.LngLatBounds(
    map.unproject([padding.left, height - padding.bottom]),
    map.unproject([width - padding.right, padding.top]),
  );
  bounds.extend(feature.geometry.coordinates);
  map.fitBounds(bounds, { padding: margin, duration: 400 });
}

// Karte so verschieben, dass alle Angebote sichtbar sind
function fitMapTo(features, animate) {
  if (features.length === 0) return;
  // Die Karte kann erst ausgerichtet werden, wenn sie fertig geladen ist
  // (isStyleLoaded() taugt dafür nicht: es ist auch kurz nach neuen Daten false)
  if (!mapReady) {
    map.once('load', () => fitMapTo(features, animate));
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  for (const feature of features) bounds.extend(feature.geometry.coordinates);
  map.fitBounds(bounds, { padding: 100, maxZoom: DETAIL_ZOOM + 1, animate });
}

// ---------- Beschriftete Orte: Punkt mit Angeboten darunter ----------

const CIRCLE_LAYERS = ['clusters', 'cluster-count', 'offer-points', 'selected-point'];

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
  if (features.some((feature) => feature.properties.id === state.selectedId)) box.classList.add('selected');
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
  } else if (searchTerm()) {
    headingElement.textContent = `${count} Treffer für „${searchTerm()}“ (überall)`;
  } else {
    headingElement.textContent = `${count} ${count === 1 ? 'Angebot' : 'Angebote'} im Kartenausschnitt`;
  }

  listElement.replaceChildren();

  // Bei einer Suche: passende Anbieter über den Angeboten
  if (searchTerm() && state.providers.length > 0) {
    const box = element('div', 'provider-hits');
    box.append(element('span', 'meta', 'Anbieter:'));
    for (const provider of state.providers) box.append(providerButton(provider, provider.displayName));
    listElement.append(box);
  }

  if (count === 0) {
    const text = state.mode !== 'area'
      ? 'Keine aktiven Angebote.'
      : searchTerm()
        ? 'Keine Angebote gefunden. Versuche einen anderen Begriff.'
        : 'Hier gibt es gerade nichts Passendes. Verschiebe die Karte, zoome heraus oder ändere die Suche.';
    listElement.append(element('p', 'empty', text));
    return;
  }
  // Das ausgewählte Angebot steht immer ganz oben, der Rest in der gewohnten Reihenfolge
  const selected = state.features.filter((feature) => feature.properties.id === state.selectedId);
  const others = state.features.filter((feature) => feature.properties.id !== state.selectedId);
  for (const feature of [...selected, ...others]) {
    listElement.append(offerCard(feature));
  }

  // Mit Auswahl an den Anfang der Liste springen. Bewusst nur die Liste scrollen
  // (kein scrollIntoView): Das würde auf dem Handy auch das Listen-Blatt aufziehen.
  if (selected.length > 0) listElement.scrollTop = 0;
}

// Angebot auswählen (oder wieder zuklappen, wenn es schon ausgewählt ist)
function selectOffer(id) {
  state.selectedId = state.selectedId === id ? null : id;
  // Auf dem Handy das Listen-Blatt aufziehen, damit man die Details sieht
  if (state.selectedId && panel.dataset.sheet === 'peek') setSheet('half');
  renderList();
  renderPlaceMarkers();
  const selected = highlightSelected();
  if (selected) bringIntoView(selected);
}

// ---------- Listen-Blatt auf dem Handy ----------
//
// Das Blatt ist immer gleich hoch und wird nur nach unten verschoben (CSS
// transform). Welche Höhe sichtbar ist, steht in data-sheet; style.css legt
// die Verschiebung dafür fest.

const SHEET_STATES = ['peek', 'half', 'full'];

function setSheet(name) {
  panel.dataset.sheet = name;
  panel.style.transform = ''; // Verschiebung beim Ziehen zurücknehmen, CSS übernimmt
}

// Ziehen am Griff: das Blatt folgt dem Finger; beim Loslassen rastet es in
// der nächsten Stufe ein. Ein Tippen ohne Ziehen schaltet eine Stufe weiter.
let drag = null;

sheetHandle.addEventListener('pointerdown', (event) => {
  if (floatingPanel.matches) return; // nur auf dem Handy
  const offset = panel.getBoundingClientRect().top - panel.parentElement.getBoundingClientRect().top;
  drag = { startY: event.clientY, startOffset: offset, moved: 0 };
  sheetHandle.setPointerCapture(event.pointerId);
  panel.classList.add('dragging');
});

sheetHandle.addEventListener('pointermove', (event) => {
  if (!drag) return;
  drag.moved = event.clientY - drag.startY;
  const offset = Math.max(0, drag.startOffset + drag.moved);
  // Die Grundposition aus CSS abziehen, weil transform relativ dazu verschiebt
  panel.style.transform = `translateY(${offset - panel.offsetTop}px)`;
});

sheetHandle.addEventListener('pointerup', () => {
  if (!drag) return;
  panel.classList.remove('dragging');
  const index = SHEET_STATES.indexOf(panel.dataset.sheet);
  let next;
  if (Math.abs(drag.moved) < 8) {
    next = SHEET_STATES[(index + 1) % SHEET_STATES.length]; // getippt
  } else if (drag.moved < 0) {
    next = SHEET_STATES[Math.min(index + 1, 2)]; // nach oben gezogen
  } else {
    next = SHEET_STATES[Math.max(index - 1, 0)]; // nach unten gezogen
  }
  drag = null;
  setSheet(next);
});

function offerCard(feature) {
  const offer = feature.properties;
  const isSelected = offer.id === state.selectedId;
  const card = element('article', isSelected ? 'offer-card selected' : 'offer-card');

  // Auszeichnungen: Die erste mit Logo (z. B. Bioland) steht am rechten Rand
  // der Kachel. Gibt es kein Logo, zeigen wir eine als Text-Chip und die
  // übrigen nur als Anzahl („+2“). Alle stehen vollständig auf der Angebotsseite.
  const badges = offer.badges || [];
  const seal = badges.find((badge) => badge.image);

  const image = element('img', 'card-image');
  image.src = offer.image;
  image.alt = '';
  image.style.background = offer.color;
  markPlaceholder(image, offer.image);
  image.addEventListener('click', () => selectOffer(offer.id));

  const body = element('div', 'card-body');
  // Der Titel ist ein Knopf: Klick klappt die Details auf oder zu
  const title = element('button', 'card-title', offer.title);
  title.type = 'button';
  title.setAttribute('aria-expanded', String(isSelected));
  title.addEventListener('click', () => selectOffer(offer.id));
  body.append(title);
  body.append(element('span', 'price', offer.price));
  const place = element('span', 'meta', [offer.placeName, offer.remaining].filter(Boolean).join(' · '));
  body.append(place);

  // Siegel-Logo (Name als Tooltip)
  let logo = null;
  if (seal) {
    logo = element('img', 'seal');
    logo.src = seal.image;
    logo.alt = seal.name;
    logo.title = seal.verified ? `${seal.name} (von der Moderation geprüft)` : seal.name;
  }
  // Aufgeklappt steht das Siegel klein hinter dem Ort
  if (logo && isSelected) place.append(' ', logo);
  if (!isSelected) {
    // Unterste Zeile: Anbietername (Klick zeigt alle seine Angebote) und
    // höchstens ein Chip. In der Liste eines einzelnen Anbieters fehlt der Name.
    const line = element('div', 'card-provider');
    if (state.mode !== 'provider') line.append(providerButton(offer, offer.displayName));
    if (!seal && badges.length > 0) line.append(badgeChips(badges));
    body.append(line);
  }

  if (isSelected) body.append(offerDetails(feature));

  // Schmaler Streifen am rechten Rand in der Kategoriefarbe, Name als Tooltip
  const stripe = element('span', 'category-stripe');
  stripe.style.background = offer.color;
  stripe.title = offer.categoryLabel;
  card.append(image, body);
  // Zugeklappt: Siegel am rechten Rand, senkrecht mittig
  if (logo && !isSelected) {
    const sealBox = element('div', 'card-seal');
    sealBox.append(logo);
    card.append(sealBox);
  }
  card.append(stripe);
  return card;
}

// Ein Text-Chip für die erste Auszeichnung, weitere als „+2“ (Namen im Tooltip)
function badgeChips(badges) {
  const list = element('ul', 'badges small');
  const first = badges[0];
  // ✓ = von der Moderation geprüft
  const item = element('li', first.verified ? 'verified' : '', first.verified ? `${first.name} ✓` : first.name);
  item.title = first.verified ? `${first.name} (von der Moderation geprüft)` : first.name;
  list.append(item);
  if (badges.length > 1) {
    const more = element('li', 'more', `+${badges.length - 1}`);
    more.title = badges.slice(1).map((badge) => badge.name).join(', ');
    list.append(more);
  }
  return list;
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
  const page = element('a', 'button small', 'Weitere Details');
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
