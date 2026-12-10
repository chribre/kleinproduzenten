// Small map on the offer page and the provider page.
// A coarsened location is shown as a circle (area) instead of a pin.
//
// The provider page additionally shows the places of all offers
// (data-places, a list of [lon, lat]) as small dots, and the map zooms
// so everything is visible.

// Main colour from the stylesheet (--green), so custom CSS recolours the map too
const mainColor = getComputedStyle(document.documentElement).getPropertyValue('--green').trim() || '#33691e';
const mapElement = document.getElementById('map');
const position = [Number(mapElement.dataset.offerLon), Number(mapElement.dataset.offerLat)];
const isExact = mapElement.dataset.exact === 'yes';

const map = new maplibregl.Map({
  container: mapElement,
  attributionControl: false, // credits are always visible as text (views/map-credit.ts)
  style: mapElement.dataset.style,
  center: position,
  zoom: 13,
  scrollZoom: false, // the mouse wheel scrolls the page, zooming only with the buttons
});
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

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
      // The circle should have a radius of about 200 m (the grid cell is 400 m wide).
      // In central Europe that is about 33 pixels at zoom 14; the size doubles
      // with every zoom level. Hence the values below.
      'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, 2, 18, 528],
      'circle-color': mainColor,
      'circle-opacity': 0.2,
      'circle-stroke-color': mainColor,
      'circle-stroke-width': 2,
    },
  });
});
