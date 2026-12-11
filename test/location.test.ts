// Tests for coarsening locations (src/offers/location.ts) and place search results.
// Run with: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coarsen } from '../src/offers/location.ts';

// place-search.ts reads the settings, which need a database address (not used here)
process.env['DATABASE_URL'] ??= 'postgres://unused';
const { toPlace } = await import('../src/site/place-search.ts');

// Distance of two points in metres (approximation, good enough for short distances)
function distanceMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLon = (a.lon - b.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

test('the coarsened point is at most half a cell diagonal away', () => {
  const garden = { lat: 51.34123, lon: 12.38456 };
  const shown = coarsen(garden);
  assert.ok(distanceMeters(garden, shown) <= 400 * Math.SQRT1_2 + 1);
});

test('the coarsened point is not the real point', () => {
  const garden = { lat: 51.34123, lon: 12.38456 };
  assert.notDeepEqual(coarsen(garden), garden);
});

test('nearby points in the same cell land on the same point', () => {
  // Two offers from the same plot, about 10 m apart.
  // (Points near the cell centre are used. A plot right on a cell border may
  // give two neighbouring cells; that is fine, both points are still
  // imprecise.)
  const center = coarsen({ lat: 51.34123, lon: 12.38456 });
  const first = coarsen({ lat: center.lat + 0.00005, lon: center.lon });
  const second = coarsen({ lat: center.lat, lon: center.lon + 0.0001 });
  assert.deepEqual(first, center);
  assert.deepEqual(second, center);
});

test('coarsening twice reveals nothing new', () => {
  const once = coarsen({ lat: 48.1371, lon: 11.5754 });
  assert.deepEqual(coarsen(once), once);
});

test('works in the southern hemisphere and west of Greenwich', () => {
  const point = { lat: -33.8688, lon: -70.6693 };
  assert.ok(distanceMeters(point, coarsen(point)) <= 400 * Math.SQRT1_2 + 1);
});

test('place search: Photon result becomes name, hint and point', () => {
  const place = toPlace({
    geometry: { coordinates: [12.81, 53.27] },
    properties: { name: 'Mirow', city: 'Mirow', county: 'Mecklenburgische Seenplatte', state: 'Mecklenburg-Vorpommern' },
  });
  assert.deepEqual(place, { name: 'Mirow', detail: 'Mecklenburgische Seenplatte', lat: 53.27, lon: 12.81 });

  // An address without a name: street and house number
  const address = toPlace({
    geometry: { coordinates: [12.8, 53.2] },
    properties: { street: 'Dorfstraße', housenumber: '3', city: 'Starsow', state: 'Mecklenburg-Vorpommern' },
  });
  assert.equal(address.name, 'Dorfstraße 3');
  assert.equal(address.detail, 'Starsow, Mecklenburg-Vorpommern');
});
