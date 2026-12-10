// Tests for the offer form validation (src/offers/validation.ts).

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

test('a valid form is accepted', () => {
  const result = parseOfferForm(validForm);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.priceCents, 150); // "1,50" with a comma becomes 150 cents
    assert.equal(result.value.quantity, 8);
    assert.equal(result.value.pricePerUnit, true);
    assert.equal(result.value.askBeforeExpiry, true);
  }
});

test('missing location on the map gives an error', () => {
  const result = parseOfferForm({ ...validForm, lat: '', lon: '' });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.errors.join(), /Karte/);
});

test('fixed price needs an amount', () => {
  const result = parseOfferForm({ ...validForm, price_type: 'fixed', price: '' });
  assert.equal(result.ok, false);
});

test('negotiable without an amount is allowed', () => {
  const result = parseOfferForm({ ...validForm, price: '' });
  assert.equal(result.ok, true);
});

test('a price entered for "free" is ignored', () => {
  const result = parseOfferForm({ ...validForm, price_type: 'free', price: '3' });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.priceCents, null);
});

test('unknown category is rejected', () => {
  const result = parseOfferForm({ ...validForm, category: 'waffen' });
  assert.equal(result.ok, false);
});

test('duration above the maximum is rejected', () => {
  const result = parseOfferForm({ ...validForm, duration_days: '365' });
  assert.equal(result.ok, false);
});
