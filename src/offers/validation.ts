// Prüft die Eingaben aus dem Angebotsformular.
//
// Alles, was aus einem Formular kommt, ist zunächst nur Text und kann falsch
// oder absichtlich manipuliert sein. Diese Datei wandelt den Text in saubere
// Werte um oder sammelt verständliche Fehlermeldungen.

import { findCategory } from './categories.ts';
import { isValidPoint, type Point } from './location.ts';

export type OfferInput = {
  title: string;
  description: string;
  category: string;
  quantity: number | null;
  unit: string | null;
  priceType: 'vb' | 'fixed' | 'free';
  priceCents: number | null;
  pricePerUnit: boolean;
  location: Point;
  locationIsExactPublic: boolean;
  placeName: string;
  pickupInfo: string;
  durationDays: number;
  askBeforeExpiry: boolean;
  // Dauerangebot: läuft nicht fest ab, sondern bleibt nach jeder Bestätigung 90 Tage sichtbar
  isPermanent: boolean;
  seasonStart: number | null; // Monat 1–12, leer = ganzjährig
  seasonEnd: number | null;
};

export const UNITS = ['Stück', 'kg', 'g', 'Liter', 'Glas', 'Bund', 'Kiste', 'Tüte'];
export const DURATIONS = [3, 7, 14, 30];
export const MAX_DURATION_DAYS = 60;

// Dauerangebote: nach einer Bestätigung so viele Tage sichtbar …
export const PERMANENT_DAYS = 90;
// … und so viele Tage vor Ablauf fragt „Meine Seite“ dezent „Gibt es das noch?“
export const PERMANENT_ASK_DAYS = 30;

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export type ValidationResult =
  | { ok: true; value: OfferInput }
  | { ok: false; errors: string[] };

// form: die Felder des Formulars als einfache Liste von Name → Text
export function parseOfferForm(form: Record<string, string>): ValidationResult {
  const errors: string[] = [];
  const text = (name: string) => (form[name] ?? '').trim();

  const title = text('title');
  if (title.length < 3 || title.length > 120) {
    errors.push('Der Titel muss zwischen 3 und 120 Zeichen lang sein.');
  }

  const description = text('description');
  if (description.length > 2000) {
    errors.push('Die Beschreibung darf höchstens 2000 Zeichen lang sein.');
  }

  const category = text('category');
  if (!findCategory(category)) {
    errors.push('Bitte eine Kategorie wählen.');
  }

  // Menge ist freiwillig. Deutsche Schreibweise mit Komma erlauben.
  let quantity: number | null = null;
  let unit: string | null = null;
  if (text('quantity') !== '') {
    quantity = Number(text('quantity').replace(',', '.'));
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 99_999) {
      errors.push('Die Menge muss eine Zahl größer als 0 sein.');
    }
    unit = text('unit');
    if (!UNITS.includes(unit)) {
      errors.push('Bitte eine Einheit für die Menge wählen.');
    }
  }

  const priceType = text('price_type') as OfferInput['priceType'];
  let priceCents: number | null = null;
  if (!['vb', 'fixed', 'free'].includes(priceType)) {
    errors.push('Bitte angeben, ob das Angebot etwas kostet.');
  }
  // Bei VB ist ein Preis freiwillig, bei Festpreis Pflicht, bei "zu verschenken" leer.
  if (priceType !== 'free' && text('price') !== '') {
    const euros = Number(text('price').replace(',', '.'));
    if (!Number.isFinite(euros) || euros < 0 || euros > 10_000) {
      errors.push('Der Preis muss eine Zahl in Euro sein, z. B. 2,50.');
    } else {
      priceCents = Math.round(euros * 100);
    }
  }
  if (priceType === 'fixed' && priceCents === null) {
    errors.push('Bei einem festen Preis bitte den Preis eintragen.');
  }
  const pricePerUnit = form['price_per_unit'] === 'on' && quantity !== null && priceCents !== null;

  const location = { lat: Number(form['lat']), lon: Number(form['lon']) };
  if (!isValidPoint(location) || (form['lat'] ?? '') === '') {
    errors.push('Bitte den Abholort auf der Karte antippen.');
  }

  const placeName = text('place_name');
  if (placeName.length > 100) {
    errors.push('Die Ortsangabe darf höchstens 100 Zeichen lang sein.');
  }

  const pickupInfo = text('pickup_info');
  if (pickupInfo.length > 300) {
    errors.push('Die Abholzeiten dürfen höchstens 300 Zeichen lang sein.');
  }

  // Laufzeit: Anzahl Tage oder "dauer" für ein Dauerangebot
  const isPermanent = text('duration_days') === 'dauer';
  const durationDays = isPermanent ? PERMANENT_DAYS : Number(text('duration_days'));
  if (!isPermanent && (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS)) {
    errors.push(`Die Laufzeit muss zwischen 1 und ${MAX_DURATION_DAYS} Tagen liegen.`);
  }

  // Saison (nur bei Dauerangeboten): beide Monate oder keiner
  let seasonStart: number | null = null;
  let seasonEnd: number | null = null;
  if (isPermanent && (text('season_start') !== '' || text('season_end') !== '')) {
    seasonStart = Number(text('season_start'));
    seasonEnd = Number(text('season_end'));
    const isMonth = (m: number) => Number.isInteger(m) && m >= 1 && m <= 12;
    if (!isMonth(seasonStart) || !isMonth(seasonEnd)) {
      errors.push('Für die Saison bitte beide Monate wählen (oder keinen für ganzjährig).');
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      title,
      description,
      category,
      quantity,
      unit,
      priceType,
      priceCents: priceType === 'free' ? null : priceCents,
      pricePerUnit,
      location,
      locationIsExactPublic: form['exact_public'] === 'on',
      placeName,
      pickupInfo,
      durationDays,
      askBeforeExpiry: !isPermanent && form['ask_before_expiry'] === 'on',
      isPermanent,
      seasonStart,
      seasonEnd,
    },
  };
}
