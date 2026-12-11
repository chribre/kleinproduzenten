// Home page: full-screen map with search field and result list.
//
// The list has two modes:
//   area      all offers in the visible map area (default), with search and filters
//   provider  all offers of one provider (e.g. after clicking a provider name)
//
// Members of groups also get the chip "Gruppen" (checkboxes "Alle" and one per
// group). With groups chosen, the list shows only the offers of their members
// in the map area, and the newest request above them.
//
// On phones the list is a bottom sheet with three heights: peek (heading
// only), half (half the screen), full. Dragging or tapping the handle
// changes the height.
//
// The map shows offers depending on the available space:
//   far away   coloured circles; nearby offers merge into a circle with a count
//   medium     from LABEL_ZOOM, when only a few places are in view: dot with title and price
//   close up   from DETAIL_ZOOM: dot with a small list including images

// Colours from the stylesheet (style.css :root), so custom CSS recolours the map too
const cssColor = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const mainColor = cssColor('--green', '#33691e');
const highlightColor = cssColor('--highlight', '#ffd600');
const onMainColor = cssColor('--on-color', '#ffffff');
const LABEL_ZOOM = 11;
const DETAIL_ZOOM = 14;
const MAX_LABELED_PLACES = 15; // more labelled places would cover the map

const mapElement = document.getElementById('map');
const listElement = document.getElementById('list');
const headingElement = document.getElementById('panel-heading');
const filterForm = document.getElementById('filters');
const closeProviderButton = document.getElementById('close-provider');
const panel = document.getElementById('panel');
const sheetHandle = document.getElementById('sheet-handle');
const groupMenu = document.getElementById('group-menu'); // only for group members
const groupChip = document.getElementById('group-chip');
const groupAll = document.getElementById('group-all');

// What is shown right now
const state = {
  mode: 'area',
  provider: null, // { username, displayName } in provider mode
  features: [], // offers loaded last
  detailMarkers: [], // place markers with a list (close up only)
  selectedId: null, // selected offer (expanded in the side panel)
  fitted: false, // has the map already been fitted to the provider's offers?
  providers: [], // providers whose name matches the search
  lastSearch: '', // last search term (a new term fits the map to the results)
  groupIds: [], // chosen groups (tab "Gruppe"), empty = tab "Alle"
  groupNews: [], // chosen groups with their number of new offers (at most two boxes)
};

// In the group tab? (Only in area mode; the provider view ignores it.)
function inGroup() {
  return state.mode === 'area' && state.groupIds.length > 0;
}

// The group checkboxes (without "Alle")
function groupBoxes() {
  return groupMenu ? [...groupMenu.querySelectorAll('input[name="kreis"]')] : [];
}

// Is a search term entered? Then we search everywhere, not only in the map area.
function searchTerm() {
  return state.mode === 'area' ? filterForm.elements.q.value.trim() : '';
}

// Was the page opened with ?anbieter=… (link from an offer page)?
const startProvider = new URLSearchParams(location.search).get('anbieter');
if (startProvider) {
  state.mode = 'provider';
  state.provider = { username: startProvider, displayName: startProvider };
}

// Or with ?gruppe=3 (link from the group page)?
const startGroups = (new URLSearchParams(location.search).get('gruppe') ?? '').split(',');
for (const box of groupBoxes()) box.checked = startGroups.includes(box.value);
state.groupIds = groupBoxes().filter((box) => box.checked).map((box) => box.value);

// ---------- Create the map ----------

// The browser remembers the last map position for this tab (sessionStorage),
// so coming back from e.g. the messages returns to the same place instead
// of the starting point.
const savedView = JSON.parse(sessionStorage.getItem('kartenansicht') || 'null');

const map = new maplibregl.Map({
  container: mapElement,
  attributionControl: false, // credits are always visible as text (views/map-credit.ts)
  style: document.documentElement.dataset.theme === 'dark' ? mapElement.dataset.styleDark : mapElement.dataset.style,
  center: savedView ? savedView.center : [Number(mapElement.dataset.lon), Number(mapElement.dataset.lat)],
  zoom: savedView ? savedView.zoom : Number(mapElement.dataset.zoom),
});
map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), 'top-right');

// Search field and list float above the map. With this padding the map
// leaves out the covered parts when centring and fitting, so offers do not
// end up behind the list or the search field.
//   large screen: list on the left
//   phone: search field on top, list sheet at the bottom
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
    clusterMaxZoom: DETAIL_ZOOM - 1, // no clustering from DETAIL_ZOOM on
    clusterRadius: 40,
  });

  // These three circle layers are hidden as soon as the labelled place markers take over.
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
    paint: { 'text-color': onMainColor },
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
      'circle-stroke-color': onMainColor,
    },
  });

  // Highlight of the selected offer: its own unclustered dot above all others,
  // so it is visible even when the offer sits inside a cluster circle.
  map.addSource('selected', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'selected-point',
    type: 'circle',
    source: 'selected',
    paint: {
      'circle-color': ['get', 'color'],
      'circle-radius': 12,
      'circle-stroke-width': 5,
      'circle-stroke-color': highlightColor,
    },
  });

  // Click on a cluster: zoom in until all offers inside it are visible
  map.on('click', 'clusters', async (event) => {
    const cluster = event.features[0];
    const leaves = await map.getSource('offers').getClusterLeaves(cluster.properties.cluster_id, Infinity);
    fitMapTo(leaves, true);
  });

  // Click on a single circle: zoom in to the detail view
  map.on('click', 'offer-points', (event) => {
    map.easeTo({ center: event.features[0].geometry.coordinates, zoom: DETAIL_ZOOM + 1 });
  });

  for (const layer of ['clusters', 'offer-points']) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }

  showOnMap(state.features);
});

// In area mode, reload on every map move.
// In the other modes the offers stay the same; only the place markers are redrawn.
map.on('moveend', () => {
  const center = map.getCenter();
  sessionStorage.setItem('kartenansicht', JSON.stringify({ center: [center.lng, center.lat], zoom: map.getZoom() }));
  // During a search the results stay the same wherever the map moves
  if (state.mode === 'area' && !searchTerm()) loadOffers();
  else renderPlaceMarkers();
});

// Search and filters apply to the map area; filtering in the provider view
// therefore returns to the area view.
// The group chip sits in the same row but has its own handler (below)
filterForm.addEventListener('change', (event) => {
  if (!groupMenu?.contains(event.target)) filtersChanged();
});

// Enter in the search field does not reload the page: the list updates by itself
filterForm.addEventListener('submit', (event) => event.preventDefault());

// While typing, search only after a short pause (not on every letter)
let searchTimer = null;
filterForm.elements.q.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(filtersChanged, 350);
});

// Filter panel (categories, badge groups, "Zu verschenken"): the chip turns
// green when something is selected
const categoryMenu = document.getElementById('category-menu');
const categorySummary = document.getElementById('category-summary');

function updateCategoryLabel() {
  // The chip is always called "Filter"; it turns green when something is selected
  const anyChecked = categoryMenu.querySelector('input:checked') !== null;
  categorySummary.classList.toggle('active', anyChecked);
}
categoryMenu.addEventListener('change', () => {
  updateCategoryLabel();
  updateCategoryIcons();
});

// Round category buttons: a click sets or clears the matching checkbox in the filter panel.
// Only categories present in the map area are visible (plus selected ones, so they can be cleared).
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

// A click outside closes the open panel
document.addEventListener('click', (event) => {
  if (categoryMenu.open && !categoryMenu.contains(event.target)) categoryMenu.open = false;
});

function filtersChanged() {
  if (state.mode === 'provider') switchToArea();
  else loadOffers();
}

closeProviderButton.addEventListener('click', switchToArea);

// Group chip: "Alle" clears the groups, ticking groups chooses them.
// The map stays where it is.
groupMenu?.addEventListener('change', (event) => {
  if (event.target === groupAll) for (const box of groupBoxes()) box.checked = false;
  chooseGroups(groupBoxes().filter((box) => box.checked).map((box) => box.value));
});
document.addEventListener('click', (event) => {
  if (groupMenu?.open && !groupMenu.contains(event.target)) groupMenu.open = false;
});

function chooseGroups(ids) {
  state.mode = 'area';
  state.groupIds = ids;
  history.replaceState(null, '', ids.length > 0 ? `/?gruppe=${ids.join(',')}` : '/');
  updatePanelHeader();
  loadOffers();
}

// Load right away, even if map tiles are still missing (or the tile service is unreachable)
updatePanelHeader();
loadOffers();

// ---------- Switching modes ----------

function switchToArea() {
  state.mode = 'area';
  history.replaceState(null, '', state.groupIds.length > 0 ? `/?gruppe=${state.groupIds.join(',')}` : '/');
  updatePanelHeader();
  loadOffers();
}

function switchToProvider(provider) {
  // Search and filters do not apply to the provider view, so clear them
  filterForm.reset();
  state.mode = 'provider';
  state.provider = provider;
  history.replaceState(null, '', `/?anbieter=${encodeURIComponent(provider.username)}`);
  updatePanelHeader();
  loadOffers({ fitMap: true });
}

function updatePanelHeader() {
  // The provider view has a button back to the map area and a link to the provider page
  closeProviderButton.hidden = state.mode !== 'provider';
  if (groupMenu) {
    groupMenu.hidden = state.mode === 'provider';
    groupAll.checked = state.groupIds.length === 0;
    groupChip.classList.toggle('active', state.groupIds.length > 0);
  }
}

// ---------- Loading offers ----------

async function loadOffers(options = {}) {
  const params = new URLSearchParams();

  if (state.mode === 'provider') {
    params.set('anbieter', state.provider.username);
  } else {
    const bounds = map.getBounds();
    if (inGroup()) params.set('nur_gruppe', state.groupIds.join(','));
    // With a search term the server searches everywhere and ignores the area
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
  state.groupNews = data.groups ?? [];
  updateCategoryIcons();

  // When opened via a link we only know the username; the first offer provides the display name.
  if (state.mode === 'provider' && data.features.length > 0) {
    state.provider.displayName = data.features[0].properties.displayName;
    updatePanelHeader();
  }

  renderList();
  showOnMap(state.features);

  // New search term: fit the map to all results
  const search = searchTerm();
  if (search && search !== state.lastSearch) options.fitMap = true;
  state.lastSearch = search;

  if (options.fitMap) {
    fitMapTo(state.features, true);
  } else if (state.mode === 'provider' && startProvider && !state.fitted) {
    // Opened via a link: jump to the right place without animation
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

// Highlight the selected offer (yellow ring)
function highlightSelected() {
  const selected = state.features.find((feature) => feature.properties.id === state.selectedId);
  const source = map.getSource('selected');
  if (source) source.setData({ type: 'FeatureCollection', features: selected ? [selected] : [] });
  return selected;
}

// If the selected offer is outside the visible area, zoom out just enough to
// include it. No flight: the current area stays visible.
function bringIntoView(feature) {
  const padding = map.getPadding();
  const canvas = map.getCanvas();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  // Margin so the dot does not stick to the edge. More room at the bottom,
  // where the label hangs below the dot when zoomed in.
  const margin = { top: 50, right: 60, bottom: 110, left: 60 };
  const point = map.project(feature.geometry.coordinates);
  const inside =
    point.x >= padding.left + margin.left && point.x <= width - padding.right - margin.right &&
    point.y >= padding.top + margin.top && point.y <= height - padding.bottom - margin.bottom;
  if (inside) return;

  // visible area (without the parts covered by list and search field) plus the dot
  const bounds = new maplibregl.LngLatBounds(
    map.unproject([padding.left, height - padding.bottom]),
    map.unproject([width - padding.right, padding.top]),
  );
  bounds.extend(feature.geometry.coordinates);
  map.fitBounds(bounds, { padding: margin, duration: 400 });
}

// Move the map so all offers are visible
function fitMapTo(features, animate) {
  if (features.length === 0) return;
  // The map can only be fitted once it has loaded
  // (isStyleLoaded() does not work here: it is briefly false after new data too)
  if (!mapReady) {
    map.once('load', () => fitMapTo(features, animate));
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  for (const feature of features) bounds.extend(feature.geometry.coordinates);
  map.fitBounds(bounds, { padding: 100, maxZoom: DETAIL_ZOOM + 1, animate });
}

// ---------- Labelled places: dot with offers below ----------

const CIRCLE_LAYERS = ['clusters', 'cluster-count', 'offer-points', 'selected-point'];

function renderPlaceMarkers() {
  for (const marker of state.detailMarkers) marker.remove();
  state.detailMarkers = [];

  // Merge offers that are close together on screen into one place, or their
  // labels would overlap. Because of coarsening, several offers often share
  // the same point anyway.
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

  // Is there enough room for labels?
  const zoom = map.getZoom();
  const detailed = zoom >= DETAIL_ZOOM;
  const labeled = detailed || (zoom >= LABEL_ZOOM && places.length <= MAX_LABELED_PLACES);

  // Show either the circles or the labelled places, never both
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
const GROUP_PIXELS = 120; // places closer than this many pixels share one list

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// detailed = true: with preview image, otherwise title and price only (compact)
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
    link.href = offerPageUrl(offer);
    // A click shows the details in the side panel instead of changing the page
    link.addEventListener('click', (event) => {
      event.preventDefault();
      selectOffer(offer.id);
    });
    if (detailed) {
      const thumb = element('img', 'thumb');
      thumb.alt = '';
      thumb.style.background = offer.color;
      showImage(thumb, offer.image);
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

// ---------- Side panel ----------

// Elements are built with textContent instead of innerHTML, so text from
// offers is never interpreted as HTML.
function renderList() {
  const count = state.features.length;
  if (state.mode === 'provider') {
    headingElement.textContent = `${count} ${count === 1 ? 'Angebot' : 'Angebote'} von ${state.provider.displayName}`;
  } else if (searchTerm()) {
    headingElement.textContent = `${count} Treffer für „${searchTerm()}“${inGroup() ? ' in der Gruppe' : ' (überall)'}`;
  } else if (inGroup()) {
    headingElement.textContent = `${count} ${count === 1 ? 'Angebot' : 'Angebote'} der Gruppe hier`;
  } else {
    headingElement.textContent = `${count} ${count === 1 ? 'Angebot' : 'Angebote'} im Kartenausschnitt`;
  }

  listElement.replaceChildren();
  if (inGroup()) listElement.append(...groupNewsBoxes());

  // When searching: matching providers above the offers
  if (searchTerm() && state.providers.length > 0) {
    const box = element('div', 'provider-hits');
    box.append(element('span', 'meta', 'Anbieter:'));
    for (const provider of state.providers) box.append(providerButton(provider, provider.displayName));
    listElement.append(box);
  }

  if (count === 0) {
    const text = state.mode !== 'area'
      ? 'Keine aktiven Angebote.'
      : inGroup() && !searchTerm()
        ? 'Hier hat die Gruppe gerade nichts. Verschiebe die Karte oder zoome heraus.'
      : searchTerm()
        ? 'Keine Angebote gefunden. Versuche einen anderen Begriff.'
        : 'Hier gibt es gerade nichts Passendes. Verschiebe die Karte, zoome heraus oder ändere die Suche.';
    listElement.append(element('p', 'empty', text));
    return;
  }
  // The selected offer is always on top, the rest in the usual order
  const selected = state.features.filter((feature) => feature.properties.id === state.selectedId);
  const others = state.features.filter((feature) => feature.properties.id !== state.selectedId);
  for (const feature of [...selected, ...others]) {
    listElement.append(offerCard(feature));
  }

  // With a selection jump to the top of the list. Deliberately only the list
  // scrolls (no scrollIntoView): on phones that would also pull up the sheet.
  if (selected.length > 0) listElement.scrollTop = 0;
}

// One green box per selected group (at most two, the server picks them):
// group name, how many offers were added in the last 14 days, link to the group page
function groupNewsBoxes() {
  return state.groupNews.map((group) => {
    const box = element('div', 'group-posts-box');
    const name = element('a', 'group-name', group.groupName);
    name.href = `/gruppen/${group.groupId}`;
    box.append(name);
    const count = group.newOffers;
    box.append(element('p', 'group-post',
      count === 0 ? 'Keine neuen Angebote in den letzten 14 Tagen'
        : `${count} ${count === 1 ? 'neues Angebot' : 'neue Angebote'} in den letzten 14 Tagen`));
    return box;
  });
}

// Select an offer (or collapse it again if it is already selected)
function selectOffer(id) {
  state.selectedId = state.selectedId === id ? null : id;
  // On phones pull up the sheet, so the details are visible
  if (state.selectedId && panel.dataset.sheet === 'peek') setSheet('half');
  renderList();
  renderPlaceMarkers();
  const selected = highlightSelected();
  if (selected) bringIntoView(selected);
}

// ---------- List sheet on phones ----------
//
// The sheet always has the same height and is only moved down (CSS
// transform). data-sheet holds the visible height; style.css defines the
// offset for it.

const SHEET_STATES = ['peek', 'half', 'full'];

function setSheet(name) {
  panel.dataset.sheet = name;
  panel.style.transform = ''; // undo the drag offset, CSS takes over
}

// Dragging the handle: the sheet follows the finger and snaps to the nearest
// height on release. A tap without dragging moves one step further.
let drag = null;

sheetHandle.addEventListener('pointerdown', (event) => {
  if (floatingPanel.matches) return; // phones only
  const offset = panel.getBoundingClientRect().top - panel.parentElement.getBoundingClientRect().top;
  drag = { startY: event.clientY, startOffset: offset, moved: 0 };
  sheetHandle.setPointerCapture(event.pointerId);
  panel.classList.add('dragging');
});

sheetHandle.addEventListener('pointermove', (event) => {
  if (!drag) return;
  drag.moved = event.clientY - drag.startY;
  const offset = Math.max(0, drag.startOffset + drag.moved);
  // Subtract the base position from CSS, because transform is relative to it
  panel.style.transform = `translateY(${offset - panel.offsetTop}px)`;
});

sheetHandle.addEventListener('pointerup', () => {
  if (!drag) return;
  panel.classList.remove('dragging');
  const index = SHEET_STATES.indexOf(panel.dataset.sheet);
  let next;
  if (Math.abs(drag.moved) < 8) {
    next = SHEET_STATES[(index + 1) % SHEET_STATES.length]; // tapped
  } else if (drag.moved < 0) {
    next = SHEET_STATES[Math.min(index + 1, 2)]; // dragged up
  } else {
    next = SHEET_STATES[Math.max(index - 1, 0)]; // dragged down
  }
  drag = null;
  setSheet(next);
});

function offerCard(feature) {
  const offer = feature.properties;
  const isSelected = offer.id === state.selectedId;
  const card = element('article', isSelected ? 'offer-card selected' : 'offer-card');

  // Badges: the first one with a logo (e.g. Bioland) sits at the right edge
  // of the tile. Without a logo one badge is shown as a text chip and the rest
  // only as a count ("+2"). The offer page lists all of them.
  const badges = offer.badges || [];
  const seal = badges.find((badge) => badge.image);

  const image = element('img', 'card-image');
  image.alt = '';
  image.style.background = offer.color;
  showImage(image, offer.image);
  image.addEventListener('click', () => selectOffer(offer.id));

  const body = element('div', 'card-body');
  // The title is a button: a click expands or collapses the details
  const title = element('button', 'card-title', offer.title);
  title.type = 'button';
  title.setAttribute('aria-expanded', String(isSelected));
  title.addEventListener('click', () => selectOffer(offer.id));
  body.append(title);
  body.append(element('span', 'price', offer.price));
  const place = element('span', 'meta', [offer.placeName, offer.remaining].filter(Boolean).join(' · '));
  body.append(place);

  // Seal logo (name as tooltip)
  let logo = null;
  if (seal) {
    logo = element('img', 'seal');
    logo.src = seal.image;
    logo.alt = seal.name;
    logo.title = seal.verified ? `${seal.name} (von der Moderation geprüft)` : seal.name;
  }
  // Expanded: the seal sits small after the place
  if (logo && isSelected) place.append(' ', logo);
  if (!isSelected) {
    // Bottom line: provider name (click shows all their offers) and at most
    // one chip. The name is left out in a single provider's list.
    const line = element('div', 'card-provider');
    // Offers from other instances: provider name and server as plain text
    if (offer.remote) line.append(element('span', 'provider remote', `${offer.displayName} · ${offer.domain}`));
    else if (state.mode !== 'provider') line.append(providerButton(offer, offer.displayName));
    if (!seal && badges.length > 0) line.append(badgeChips(badges));
    body.append(line);
  }

  if (isSelected) body.append(offerDetails(feature));

  // Narrow stripe in the category colour at the right edge, name as tooltip
  const stripe = element('span', 'category-stripe');
  stripe.style.background = offer.color;
  stripe.title = offer.categoryLabel;
  card.append(image, body);
  // Collapsed: seal at the right edge, vertically centred
  if (logo && !isSelected) {
    const sealBox = element('div', 'card-seal');
    sealBox.append(logo);
    card.append(sealBox);
  }
  card.append(stripe);
  return card;
}

// A text chip for the first badge, the rest as "+2" (names in the tooltip)
function badgeChips(badges) {
  const list = element('ul', 'badges small');
  const first = badges[0];
  // ✓ = verified by moderation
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

// Expanded details: provider, description, pickup times, links
function offerDetails(feature) {
  const offer = feature.properties;
  const details = element('div', 'card-details');

  const facts = element('dl');
  // Provider as a link to the provider page (offers from other instances: name and server)
  const providerValue = element('dd');
  if (offer.remote) {
    // Their page here, fetched live from the other instance
    const remoteLink = element('a', '', offer.displayName);
    remoteLink.href = `/extern/${offer.handle}`;
    providerValue.append(remoteLink, ` · ${offer.domain}`);
  } else {
    const providerLink = element('a', '', offer.displayName);
    providerLink.href = `/${offer.username}`;
    providerValue.append(providerLink);
    // How many offers the provider has; tapping shows all of them on the map
    const count = offer.providerOfferCount;
    if (count > 1 && state.mode !== 'provider') {
      providerValue.append(element('br'), providerButton(offer, `${count} Angebote aktiv`));
    }
  }
  facts.append(element('dt', '', 'Anbieter'), providerValue);
  addFact(facts, 'Menge', offer.quantity);
  addFact(facts, 'Abholung', offer.pickupInfo);
  addFact(facts, 'Nur für', offer.groupName ? `Gruppe „${offer.groupName}“` : '');
  addFact(facts, 'Ort', offer.exact ? `${offer.placeName} (genauer Ort)` : `${offer.placeName || 'ohne Angabe'} (ungefähr)`);
  details.append(facts);

  if (offer.description) details.append(element('p', 'description', offer.description));
  if (offer.season) details.append(seasonBar(offer.season));

  // Two buttons in one row, the map link below
  const actions = element('div', 'card-actions');
  const page = element('a', 'button small', offer.remote ? `Auf ${offer.domain} ansehen` : 'Weitere Details');
  page.href = offerPageUrl(offer);
  if (offer.remote) {
    page.target = '_blank';
    page.rel = 'noopener';
  }
  actions.append(page);
  // Write to the provider: the request form on the offer page, or for
  // offers of other instances a form here that sends the message there
  const write = element('a', 'button small secondary', 'Nachricht');
  write.append(element('span', 'long', ' schreiben'));
  write.href = offer.remote ? `/angebote/extern/${offer.remoteId}` : `${offerPageUrl(offer)}#anfragen`;
  actions.append(write);
  const show = element('button', 'link card-map-link', 'Auf der Karte zeigen');
  show.type = 'button';
  show.addEventListener('click', () => {
    map.easeTo({ center: feature.geometry.coordinates, zoom: Math.max(map.getZoom(), DETAIL_ZOOM) });
  });
  details.append(actions, show);
  return details;
}

// Season bar: 12 months, in-season ones coloured, a marker for today.
// Same as src/views/season.ts on the offer page.
function seasonBar(season) {
  const bar = element('div', 'season-bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', season.label);
  bar.append(element('div', 'season-title', season.label));
  const track = element('div', 'season-track');
  'JFMAMJJASOND'.split('').forEach((letter, i) => {
    track.append(element('span', season.months.includes(i + 1) ? 'in' : '', letter));
  });
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const today = element('i', 'season-today');
  today.title = 'heute';
  today.style.left = `${((now.getMonth() + (now.getDate() - 1) / daysInMonth) / 12) * 100}%`;
  track.append(today);
  bar.append(track);
  return bar;
}

function addFact(list, label, value) {
  if (!value) return;
  list.append(element('dt', '', label), element('dd', '', value));
}

// Page of an offer: here, or on the other instance for remote offers
function offerPageUrl(offer) {
  return offer.remote ? offer.url : `/${offer.username}/${offer.id}`;
}

// Button that shows all offers of this provider
function providerButton(offer, text) {
  const button = element('button', 'link provider', text);
  button.type = 'button';
  button.addEventListener('click', () =>
    switchToProvider({ username: offer.username, displayName: offer.displayName }),
  );
  return button;
}

const PLACEHOLDER = '/static/placeholder.svg';

// Show the placeholder image whole (not cropped); real photos fill the box.
// Photos of other instances come from their server: if it does not answer,
// the placeholder appears instead.
function showImage(img, src) {
  img.src = src;
  if (src === PLACEHOLDER) img.classList.add('placeholder');
  else img.addEventListener('error', () => showImage(img, PLACEHOLDER), { once: true });
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}
