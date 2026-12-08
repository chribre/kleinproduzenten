// Tests für das Vergröbern von Standorten (src/offers/location.ts).
// Aufruf: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coarsen } from '../src/offers/location.ts';

// Abstand zweier Punkte in Metern (Näherung, für kurze Strecken genau genug)
function distanceMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLon = (a.lon - b.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

test('der vergröberte Punkt liegt höchstens eine halbe Zellendiagonale entfernt', () => {
  const garden = { lat: 51.34123, lon: 12.38456 };
  const shown = coarsen(garden);
  assert.ok(distanceMeters(garden, shown) <= 400 * Math.SQRT1_2 + 1);
});

test('der vergröberte Punkt ist nicht der echte Punkt', () => {
  const garden = { lat: 51.34123, lon: 12.38456 };
  assert.notDeepEqual(coarsen(garden), garden);
});

test('nahe Punkte in derselben Zelle landen auf demselben Punkt', () => {
  // Zwei Angebote vom selben Grundstück, etwa 10 m auseinander.
  // (Wir nehmen Punkte nahe der Zellenmitte. Liegt ein Grundstück genau auf
  // einer Zellengrenze, können zwei Nachbarzellen herauskommen. Das ist in
  // Ordnung, denn beide Punkte sind trotzdem ungenau.)
  const center = coarsen({ lat: 51.34123, lon: 12.38456 });
  const first = coarsen({ lat: center.lat + 0.00005, lon: center.lon });
  const second = coarsen({ lat: center.lat, lon: center.lon + 0.0001 });
  assert.deepEqual(first, center);
  assert.deepEqual(second, center);
});

test('mehrfaches Vergröbern verrät nichts Neues', () => {
  const once = coarsen({ lat: 48.1371, lon: 11.5754 });
  assert.deepEqual(coarsen(once), once);
});

test('funktioniert auch auf der Südhalbkugel und westlich von Greenwich', () => {
  const point = { lat: -33.8688, lon: -70.6693 };
  assert.ok(distanceMeters(point, coarsen(point)) <= 400 * Math.SQRT1_2 + 1);
});
