// Detailseite: kleine Karte mit dem Ort des Angebots.
// Ist der Ort vergröbert, zeigen wir einen Kreis (Umkreis) statt einer Nadel.

const mapElement = document.getElementById('map');
const position = [Number(mapElement.dataset.offerLon), Number(mapElement.dataset.offerLat)];
const isExact = mapElement.dataset.exact === 'yes';

const map = new maplibregl.Map({
  container: mapElement,
  style: mapElement.dataset.style,
  center: position,
  zoom: 14,
});

map.on('load', () => {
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
      'circle-color': '#33691e',
      'circle-opacity': 0.2,
      'circle-stroke-color': '#33691e',
      'circle-stroke-width': 2,
    },
  });
});
