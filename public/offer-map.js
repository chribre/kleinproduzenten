// Kleine Karte auf der Angebots- und der Anbieterseite.
// Ist der Ort vergröbert, zeigen wir einen Kreis (Umkreis) statt einer Nadel.
//
// Auf der Anbieterseite kommen zusätzlich die Orte aller Angebote dazu
// (data-places, eine Liste von [Länge, Breite]) als kleine Punkte. Die Karte
// zoomt dann so, dass alles zu sehen ist.

// Hauptfarbe aus dem Stylesheet (--green), damit „Eigenes CSS“ im Adminpanel auch die Karte umfärbt
const mainColor = getComputedStyle(document.documentElement).getPropertyValue('--green').trim() || '#33691e';
const mapElement = document.getElementById('map');
const position = [Number(mapElement.dataset.offerLon), Number(mapElement.dataset.offerLat)];
const isExact = mapElement.dataset.exact === 'yes';

const map = new maplibregl.Map({
  container: mapElement,
  style: mapElement.dataset.style,
  center: position,
  zoom: 13,
});

const places = JSON.parse(mapElement.dataset.places || '[]');

map.on('load', () => {
  if (places.length > 0) {
    map.addSource('places', {
      type: 'geojson',
      data: { type: 'MultiPoint', coordinates: places },
    });
    map.addLayer({
      id: 'places',
      type: 'circle',
      source: 'places',
      paint: { 'circle-radius': 6, 'circle-color': '#f57c00', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
    });
    const bounds = new maplibregl.LngLatBounds(position, position);
    for (const place of places) bounds.extend(place);
    map.fitBounds(bounds, { padding: { top: 30, left: 30, right: 30, bottom: 50 }, maxZoom: 13, animate: false });
  }

  if (isExact) {
    new maplibregl.Marker().setLngLat(position).addTo(map);
    return;
  }
  map.addSource('area', { type: 'geojson', data: { type: 'Point', coordinates: position } });
  map.addLayer({
    id: 'area',
    type: 'circle',
    source: 'area',
    paint: {
      // Der Kreis soll etwa 200 m Radius haben (die Gitterzelle ist 400 m breit).
      // In Mitteleuropa sind das bei Zoomstufe 14 etwa 33 Pixel; pro Zoomstufe
      // verdoppelt sich die Größe. Daraus ergeben sich die Werte unten.
      'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, 2, 18, 528],
      'circle-color': mainColor,
      'circle-opacity': 0.2,
      'circle-stroke-color': mainColor,
      'circle-stroke-width': 2,
    },
  });
});
