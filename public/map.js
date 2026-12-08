// Startseite: Karte mit allen Angeboten im sichtbaren Ausschnitt.
//
// Ablauf:
// 1. Karte anlegen (MapLibre, Kartenstil aus den Einstellungen der Instanz).
// 2. Immer wenn die Karte bewegt wird oder ein Filter sich ändert:
//    Angebote für den Ausschnitt vom Server holen (/api/angebote).
// 3. Angebote als farbige Kreise zeigen. Liegen viele nah beieinander,
//    fasst MapLibre sie zu einem Kreis mit Zahl zusammen ("Cluster").
// 4. Daneben dieselben Angebote als Liste.

const mapElement = document.getElementById('map');
const listElement = document.getElementById('list');
const filterForm = document.getElementById('filters');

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
    clusterRadius: 40,
  });

  // Zusammengefasste Kreise (mehrere Angebote)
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

  // Einzelne Angebote: Kreis in der Farbe der Kategorie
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

  // Klick auf einen Cluster: hineinzoomen
  map.on('click', 'clusters', async (event) => {
    const feature = event.features[0];
    const zoom = await map.getSource('offers').getClusterExpansionZoom(feature.properties.cluster_id);
    map.easeTo({ center: feature.geometry.coordinates, zoom });
  });

  // Klick auf ein Angebot: kleines Fenster mit Link
  map.on('click', 'offer-points', (event) => {
    const offer = event.features[0].properties;
    new maplibregl.Popup()
      .setLngLat(event.features[0].geometry.coordinates)
      .setDOMContent(popupContent(offer))
      .addTo(map);
  });

  for (const layer of ['clusters', 'offer-points']) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }

  loadOffers();
});

// Liste sofort laden, auch wenn die Kartenkacheln noch nicht da sind
// (oder der Kartendienst gerade nicht erreichbar ist).
loadOffers();
map.on('moveend', loadOffers);
filterForm.addEventListener('change', loadOffers);

async function loadOffers() {
  const bounds = map.getBounds();
  const params = new URLSearchParams({
    bbox: [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].join(','),
  });
  const filters = new FormData(filterForm);
  if (filters.get('category')) params.set('category', filters.get('category'));
  if (filters.get('free')) params.set('free', '1');

  const response = await fetch(`/api/angebote?${params}`);
  if (!response.ok) return;
  const data = await response.json();

  const source = map.getSource('offers');
  if (source) source.setData(data);
  renderList(data.features);
}

// Liste neben der Karte. Wir bauen die Elemente mit textContent statt innerHTML,
// damit Text aus Angeboten nie als HTML ausgeführt wird.
function renderList(features) {
  listElement.replaceChildren();
  if (features.length === 0) {
    listElement.append(element('p', 'empty', 'In diesem Kartenausschnitt gibt es gerade keine Angebote.'));
    return;
  }
  for (const feature of features) {
    listElement.append(offerCard(feature.properties));
  }
}

function offerCard(offer) {
  const card = element('a', 'offer-card');
  card.href = `/angebote/${offer.id}`;
  const dot = element('span', 'dot');
  dot.style.background = offer.color;
  card.append(dot, element('strong', '', offer.title));
  card.append(element('span', 'meta', [offer.categoryLabel, offer.quantity, offer.price].filter(Boolean).join(' · ')));
  card.append(element('span', 'meta', [offer.placeName, offer.remaining].filter(Boolean).join(' · ')));
  return card;
}

function popupContent(offer) {
  const box = element('div', 'popup');
  const link = element('a', '', offer.title);
  link.href = `/angebote/${offer.id}`;
  box.append(link, element('div', 'meta', [offer.quantity, offer.price].filter(Boolean).join(' · ')));
  box.append(element('div', 'meta', offer.exact ? 'Genauer Ort' : 'Ungefährer Ort (Umkreis ca. 400 m)'));
  return box;
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}
