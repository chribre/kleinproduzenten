// Angebotsformular: Abholort durch Tippen auf die Karte wählen.
// Die Koordinaten landen in den versteckten Feldern lat und lon.
// Zusätzlich schlägt das Skript die Laufzeit passend zur Kategorie vor.

const mapElement = document.getElementById('pick-map');
const latField = document.getElementById('lat');
const lonField = document.getElementById('lon');

const hasPoint = latField.value !== '' && lonField.value !== '';
const start = hasPoint
  ? [Number(lonField.value), Number(latField.value)]
  : [Number(mapElement.dataset.lon), Number(mapElement.dataset.lat)];

const map = new maplibregl.Map({
  container: mapElement,
  style: mapElement.dataset.style,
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

// Hinweis zur Kategorie (z. B. bei Pilzen) unter der Auswahl zeigen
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

// Laufzeit-Vorschlag: Beim Wechsel der Kategorie die übliche Dauer auswählen
const duration = document.getElementById('duration_days');
if (category && duration) {
  category.addEventListener('change', () => {
    const days = Number(category.selectedOptions[0]?.dataset.days);
    // Ein gewähltes Dauerangebot nicht überschreiben
    if (!days || duration.value === 'dauer') return;
    // Die kürzeste Laufzeit wählen, die mindestens so lang ist wie der Vorschlag.
    let chosen = duration.options[duration.options.length - 2].value; // längste Laufzeit (die letzte Option ist „Dauerangebot“)
    for (const option of duration.options) {
      if (option.value !== 'dauer' && Number(option.value) >= days) {
        chosen = option.value;
        break;
      }
    }
    duration.value = chosen;
  });
}

// Dauerangebot: Saison-Auswahl zeigen, die Frage „kurz vor Ablauf“ ausblenden (gibt es dort nicht)
const permanentOptions = document.getElementById('permanent-options');
const askBeforeExpiry = document.getElementById('ask-before-expiry');
if (duration && permanentOptions) {
  duration.addEventListener('change', () => {
    const permanent = duration.value === 'dauer';
    permanentOptions.hidden = !permanent;
    askBeforeExpiry.hidden = permanent;
  });
}
