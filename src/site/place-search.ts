// Place search for the location fields: suggestions while typing.
//
//   GET /ortssuche?q=Mirow&lat=53.3&lon=12.8   up to 5 places as JSON
//
// The browser asks this instance, the instance asks Photon (PHOTON_URL).
// So no foreign script runs in the page and Photon never sees the visitor's
// IP address. Answers are cached, and the instance sends at most
// MAX_PER_MINUTE requests to Photon, so a busy instance stays a fair user of
// the free public server. Without PHOTON_URL the list stays empty.

import { Hono } from 'hono';
import { config } from '../config.ts';

export type Place = { name: string; detail: string; lat: number; lon: number };

const MAX_PER_MINUTE = 60;
const CACHE_SIZE = 500;
const TIMEOUT_MS = 5_000;

const cache = new Map<string, Place[]>();
let windowStart = 0;
let requestsInWindow = 0;

// One rate limit for the whole instance: count requests per minute
function mayAskPhoton(): boolean {
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    requestsInWindow = 0;
  }
  requestsInWindow += 1;
  return requestsInWindow <= MAX_PER_MINUTE;
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
};

// Photon answers GeoJSON. Keep the name and a short hint to tell places apart.
export function toPlace({ geometry, properties: p }: PhotonFeature): Place {
  const street = [p['street'], p['housenumber']].filter(Boolean).join(' ');
  const name = p['name'] || street || p['city'] || '';
  const detail = [p['city'], p['county'] ?? p['state']]
    .filter((part, index, all) => part && part !== name && all.indexOf(part) === index)
    .join(', ');
  const [lon, lat] = geometry.coordinates;
  return { name, detail, lat, lon };
}

async function askPhoton(query: string, lat: string, lon: string): Promise<Place[]> {
  const url = new URL('/api', config.photonUrl);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '5');
  url.searchParams.set('lang', 'de');
  // Prefer places near the map centre
  if (lat && lon) {
    url.searchParams.set('lat', lat);
    url.searchParams.set('lon', lon);
  }
  const response = await fetch(url, {
    headers: { 'user-agent': `Kleinproduzenten (${config.publicUrl})` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) return [];
  const { features } = (await response.json()) as { features: PhotonFeature[] };
  return features.map(toPlace).filter((place) => place.name !== '');
}

export const placeSearchRoutes = new Hono();

placeSearchRoutes.get('/ortssuche', async (c) => {
  const query = (c.req.query('q') ?? '').trim().slice(0, 100);
  // Round the map centre so that similar requests share the cache
  const round = (value?: string) => (value && Number.isFinite(Number(value)) ? Number(value).toFixed(1) : '');
  const lat = round(c.req.query('lat'));
  const lon = round(c.req.query('lon'));
  if (!config.photonUrl || query.length < 3) return c.json([]);

  const key = `${query.toLowerCase()}|${lat}|${lon}`;
  let places = cache.get(key);
  if (!places) {
    if (!mayAskPhoton()) return c.json([]);
    try {
      places = await askPhoton(query, lat, lon);
    } catch {
      return c.json([]); // Photon slow or unreachable: no suggestions, typing still works
    }
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    cache.set(key, places);
  }
  return c.json(places);
});
