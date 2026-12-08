// Tests für die Prüfung des Angebotsformulars (src/offers/validation.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOfferForm } from '../src/offers/validation.ts';

const validForm = {
  title: 'Zucchini aus dem Garten',
  category: 'gemuese',
  description: '',
  quantity: '8',
  unit: 'kg',
  price_type: 'vb',
  price: '1,50',
  price_per_unit: 'on',
  lat: '51.34123',
  lon: '12.38456',
  place_name: 'Dorf A',
  pickup_info: '',
  duration_days: '7',
  ask_before_expiry: 'on',
};

test('ein gültiges Formular wird angenommen', () => {
  const result = parseOfferForm(validForm);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.priceCents, 150); // "1,50" mit Komma wird 150 Cent
    assert.equal(result.value.quantity, 8);
    assert.equal(result.value.pricePerUnit, true);
    assert.equal(result.value.askBeforeExpiry, true);
  }
});

test('ohne Ort auf der Karte gibt es eine Fehlermeldung', () => {
  const result = parseOfferForm({ ...validForm, lat: '', lon: '' });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.errors.join(), /Karte/);
});

test('fester Preis braucht einen Betrag', () => {
  const result = parseOfferForm({ ...validForm, price_type: 'fixed', price: '' });
  assert.equal(result.ok, false);
});

test('VB ohne Betrag ist erlaubt', () => {
  const result = parseOfferForm({ ...validForm, price: '' });
  assert.equal(result.ok, true);
});

test('bei "zu verschenken" wird ein eingegebener Preis ignoriert', () => {
  const result = parseOfferForm({ ...validForm, price_type: 'free', price: '3' });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.priceCents, null);
});

test('unbekannte Kategorie wird abgelehnt', () => {
  const result = parseOfferForm({ ...validForm, category: 'waffen' });
  assert.equal(result.ok, false);
});

test('Laufzeit über der Höchstdauer wird abgelehnt', () => {
  const result = parseOfferForm({ ...validForm, duration_days: '365' });
  assert.equal(result.ok, false);
});
