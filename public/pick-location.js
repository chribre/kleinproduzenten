// Offer and profile forms: pick the location by tapping the map.
// The coordinates go into the hidden fields lat and lon.
// The script also suggests a duration matching the category.

const mapElement = document.getElementById('pick-map');
const latField = document.getElementById('lat');
const lonField = document.getElementById('lon');

const hasPoint = latField.value !== '' && lonField.value !== '';
const start = hasPoint
  ? [Number(lonField.value), Number(latField.value)]
  : [Number(mapElement.dataset.lon), Number(mapElement.dataset.lat)];

const map = new maplibregl.Map({
  container: mapElement,
  attributionControl: false, // credits are always visible as text (views/map-credit.ts)
  style: document.documentElement.dataset.theme === 'dark' ? mapElement.dataset.styleDark : mapElement.dataset.style,
  center: start,
  zoom: hasPoint ? 15 : Number(mapElement.dataset.zoom),
});
map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), 'top-right');

const marker = new maplibregl.Marker({ draggable: true });
if (hasPoint) marker.setLngLat(start).addTo(map);

function setPoint(lngLat) {
  marker.setLngLat(lngLat).addTo(map);
  latField.value = lngLat.lat.toFixed(6);
  lonField.value = lngLat.lng.toFixed(6);
}

map.on('click', (event) => setPoint(event.lngLat));
marker.on('dragend', () => setPoint(marker.getLngLat()));

const category = document.getElementById('category');

// Show the category hint (e.g. for mushrooms) below the select
const categoryHint = document.getElementById('category-hint');
function showCategoryHint() {
  const hint = category.selectedOptions[0]?.dataset.hint ?? '';
  categoryHint.textContent = hint;
  categoryHint.hidden = hint === '';
}
if (category && categoryHint) {
  category.addEventListener('change', showCategoryHint);
  showCategoryHint();
}

// Duration suggestion: when the category changes, pick the usual duration
const duration = document.getElementById('duration_days');
if (category && duration) {
  category.addEventListener('change', () => {
    const days = Number(category.selectedOptions[0]?.dataset.days);
    // Do not overwrite a selected permanent offer
    if (!days || duration.value === 'dauer') return;
    // Pick the shortest duration at least as long as the suggestion.
    let chosen = duration.options[duration.options.length - 2].value; // longest duration (the last option is "Dauerangebot")
    for (const option of duration.options) {
      if (option.value !== 'dauer' && Number(option.value) >= days) {
        chosen = option.value;
        break;
      }
    }
    duration.value = chosen;
  });
}

// Permanent offer: show the season choice, hide "ask before expiry" (not used there)
const permanentOptions = document.getElementById('permanent-options');
const askBeforeExpiry = document.getElementById('ask-before-expiry');
if (duration && permanentOptions) {
  duration.addEventListener('change', () => {
    const permanent = duration.value === 'dauer';
    permanentOptions.hidden = !permanent;
    askBeforeExpiry.hidden = permanent;
  });
}
