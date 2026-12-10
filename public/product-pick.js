// Offer form: recognise the product in the title (e.g. "Möhren vom Feld" -> Möhre).
// Then the category is preselected and the season shown, with a friendly
// hint if the product is out of season right now. Only a hint, never a block.
// src/products/repository.ts (matchProduct) does the same on the server.

const titleField = document.getElementById('title');
const productField = document.getElementById('product_id');
const products = JSON.parse(productField.dataset.products);
const info = document.getElementById('product-info');
const infoText = document.getElementById('product-text');
const seasonHint = document.getElementById('season-hint');
const seasonHintText = document.getElementById('season-hint-text');
const categoryField = document.getElementById('category');

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

// Same as suchform() in the database: lower case, umlauts and their spellings alike
function normalize(text) {
  return text.trim().toLowerCase()
    .replaceAll('ae', 'a').replaceAll('oe', 'o').replaceAll('ue', 'u')
    .replaceAll('ä', 'a').replaceAll('ö', 'o').replaceAll('ü', 'u').replaceAll('ß', 'ss');
}

// Does the title start with this word, maybe with a plural ending?
// "mohren vom feld" starts with "mohre", "apfelsaft" not with "apfel".
function startsWithWord(title, word) {
  if (!title.startsWith(word)) return false;
  return /^(e|n|s|en|es|er)?([^a-z]|$)/.test(title.slice(word.length));
}

// The product whose name or other name the title starts with; the longest wins
function match(title) {
  const start = normalize(title);
  let best = null;
  let bestLength = 0;
  for (const product of products) {
    const words = [product.name, ...product.synonyms.split(',')].map(normalize).filter(Boolean);
    for (const word of words) {
      if (startsWithWord(start, word) && word.length > bestLength) {
        best = product;
        bestLength = word.length;
      }
    }
  }
  return best;
}

// Season as ranges of months: [[6, 11]] or [[3, 5], [9, 11]]; across new year [[11, 2]]
function ranges(months) {
  const inSeason = (m) => months.includes(((m - 1 + 12) % 12) + 1);
  return months.filter((m) => !inSeason(m - 1)).sort((a, b) => a - b).map((start) => {
    let end = start;
    while (inSeason(end + 1)) end = (end % 12) + 1;
    return [start, end];
  });
}

function seasonText(months) {
  if (months.length === 0 || months.length === 12) return 'ganzjährig';
  return ranges(months).map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}–${MONTHS[b - 1]}`)).join(', ');
}

// Show the recognised product (or nothing)
function show(product) {
  info.hidden = !product;
  seasonHint.hidden = true;
  if (!product) return;
  infoText.textContent = `Erkannt: ${product.name} · Saison ${seasonText(product.months)}`;
  const thisMonth = new Date().getMonth() + 1;
  if (product.months.length > 0 && !product.months.includes(thisMonth)) {
    seasonHintText.textContent = `${product.name} hat gerade keine Saison (${seasonText(product.months)}).`;
    seasonHint.hidden = false;
  }
}

// A new product: preselect its category and, for permanent offers, its season
function prefill(product) {
  const option = [...categoryField.options].find((o) => o.value === product.category);
  if (option && !option.disabled && categoryField.value !== product.category) {
    categoryField.value = product.category;
    categoryField.dispatchEvent(new Event('change')); // category hint and duration (pick-location.js)
  }
  const phases = ranges(product.months);
  const seasonStart = document.querySelector('[name="season_start"]');
  const seasonEnd = document.querySelector('[name="season_end"]');
  if (phases.length === 1 && product.months.length < 12 && seasonStart && seasonEnd) {
    seasonStart.value = String(phases[0][0]);
    seasonEnd.value = String(phases[0][1]);
  }
}

const byId = (id) => products.find((p) => p.id === Number(id)) ?? null;
let removed = null; // product the person removed; not recognised again for the same title

titleField.addEventListener('input', () => {
  const product = match(titleField.value);
  if (product && product === removed) return;
  removed = null;
  if (product && String(product.id) !== productField.value) prefill(product);
  productField.value = product ? String(product.id) : '';
  show(product);
});

document.getElementById('product-remove').addEventListener('click', () => {
  removed = byId(productField.value);
  productField.value = '0';
  show(null);
});

// On load (editing or after an error): the stored product; a new form guesses from the title
show(productField.value === '' ? match(titleField.value) : byId(productField.value));
if (productField.value === '') productField.value = String(match(titleField.value)?.id ?? '');
