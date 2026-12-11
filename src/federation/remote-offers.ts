// Offers from connected instances: store them and find them for the map.
//
// Stored are offers from instances this instance follows ("connected
// instances" in the instance settings) and from remote accounts someone here
// follows. They are shown on the map with a link to the original page.
// Their photo is loaded by the browser directly from the other instance
// (an exception to "everything local", see docs/foederation.md).

import { sql } from '../db.ts';
import { findCategory } from '../offers/categories.ts';
import { isValidPoint } from '../offers/location.ts';
import { categoriesMatching, likePattern } from '../offers/search.ts';
import type { MapFilter } from '../offers/repository.ts';
import { getRemoteActor } from './actors.ts';
import { allowHttp, isDomainAllowed, webUrl } from './http.ts';

export type RemoteOffer = {
  id: number;
  ap_id: string;
  domain: string;
  url: string;
  title: string;
  description: string;
  category: string;
  price: string;
  is_free: boolean;
  place_name: string;
  lat: number;
  lon: number;
  ends_at: Date;
  image_url: string;
  provider_name: string;
  provider_handle: string; // e.g. "gartenhof@ernte.dorf-b.de"
};

const MAX_DAYS = 100; // remote offers are shown at most this long without an update

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

// URL of the offer photo (first image attachment; field = 'icon' for an
// actor's picture). Only https (http while
// developing) and only from the offer's own server, so a note cannot make
// browsers load pictures from anywhere else.
export function imageUrl(note: Record<string, unknown>, fromHost: string, field = 'attachment'): string {
  const attachments = Array.isArray(note[field]) ? note[field] : [note[field]];
  for (const item of attachments) {
    if (!item || typeof item !== 'object') continue;
    const attachment = item as Record<string, unknown>;
    const mediaType = text(attachment['mediaType'], 100);
    if (attachment['type'] !== 'Image' && !mediaType.startsWith('image/')) continue;
    const url = text(attachment['url'], 500);
    if (!URL.canParse(url)) continue;
    const parsed = new URL(url);
    const httpOk = parsed.protocol === 'https:' || (allowHttp && parsed.protocol === 'http:');
    if (httpOk && parsed.host === fromHost) return parsed.href;
  }
  return '';
}

// Is the instance on this host connected (our follow was accepted)?
export async function isConnected(host: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM connections JOIN remote_actors ON remote_actors.id = connections.actor_id
    WHERE remote_actors.domain = ${host} AND connections.accepted
  `;
  return rows.length > 0;
}

export type ParsedOffer = {
  ap_id: string; url: string; title: string; description: string; category: string; price: string; is_free: boolean;
  place_name: string; lat: number; lon: number; published: Date; ends_at: Date; image_url: string; attributed_to: string;
};

// Reads an offer Note of another instance; null if it is not one.
// fromHost: host of the server it came from; the note must belong to it.
export function parseOffer(note: Record<string, unknown>, fromHost: string): ParsedOffer | null {
  // Both links are shown on pages, so they must be web links of that server
  const apId = webUrl(text(note['id'], 500), fromHost);
  if (note['type'] !== 'Note' || !apId) return null;

  // Only offers of our own software have a category; other posts are ignored
  const category = findCategory(text(note['category'], 50));
  const location = note['location'] as Record<string, unknown> | undefined;
  const point = { lat: Number(location?.['latitude']), lon: Number(location?.['longitude']) };
  const title = text(note['name'], 120);
  if (!category || !title || !isValidPoint(point)) return null;

  const published = new Date(text(note['published'], 40));
  const latest = Date.now() + MAX_DAYS * 24 * 60 * 60 * 1000;
  const endTime = Date.parse(text(note['endTime'], 40));
  return {
    ap_id: apId,
    url: webUrl(text(note['url'], 500), fromHost) || apId,
    title,
    description: text(note['description'], 2000),
    category: category.key,
    price: text(note['price'], 100),
    is_free: note['free'] === true,
    place_name: text(location?.['name'], 100),
    lat: point.lat,
    lon: point.lon,
    published: Number.isFinite(published.getTime()) ? published : new Date(),
    ends_at: new Date(Number.isFinite(endTime) ? Math.min(endTime, latest) : latest),
    image_url: imageUrl(note, fromHost),
    attributed_to: text(note['attributedTo'], 500),
  };
}

// Saves (or updates) an offer Note from another instance.
export async function saveRemoteOffer(note: Record<string, unknown>, fromHost: string): Promise<boolean> {
  const offer = parseOffer(note, fromHost);
  if (!offer) return false;
  const author = await getRemoteActor(offer.attributed_to);
  if (!author || author.domain !== fromHost) return false;

  await sql`
    INSERT INTO remote_offers
      (ap_id, actor_id, domain, url, title, description, category, price, is_free, place_name, location, published, ends_at,
       image_url)
    VALUES (
      ${offer.ap_id}, ${author.id}, ${fromHost}, ${offer.url}, ${offer.title}, ${offer.description}, ${offer.category},
      ${offer.price}, ${offer.is_free}, ${offer.place_name}, ${`SRID=4326;POINT(${offer.lon} ${offer.lat})`},
      ${offer.published}, ${offer.ends_at}, ${offer.image_url}
    )
    ON CONFLICT (ap_id) DO UPDATE SET
      title = EXCLUDED.title, description = EXCLUDED.description, category = EXCLUDED.category,
      price = EXCLUDED.price, is_free = EXCLUDED.is_free, place_name = EXCLUDED.place_name,
      location = EXCLUDED.location, url = EXCLUDED.url, ends_at = EXCLUDED.ends_at,
      image_url = EXCLUDED.image_url
  `;
  return true;
}

export async function deleteRemoteOffer(apId: string, fromHost: string): Promise<void> {
  await sql`DELETE FROM remote_offers WHERE ap_id = ${apId} AND domain = ${fromHost}`;
}

// After disconnecting an instance; offers of accounts someone here follows stay
export async function deleteRemoteOffersOf(host: string): Promise<void> {
  await sql`
    DELETE FROM remote_offers WHERE domain = ${host}
      AND actor_id NOT IN (SELECT actor_id FROM remote_follows WHERE accepted)
  `;
}

// Which remote offers may a viewer see? Those of connected instances (everyone)
// and those of accounts the viewer follows (only them).
function visibleTo(viewerId: number | null) {
  return sql`(
    remote_offers.domain IN (
      SELECT remote_actors.domain FROM connections JOIN remote_actors ON remote_actors.id = connections.actor_id
      WHERE connections.accepted)
    OR remote_offers.actor_id IN (SELECT actor_id FROM remote_follows WHERE user_id = ${viewerId ?? -1} AND accepted)
  )`;
}

// Drops offers from servers the admins' rule no longer allows
async function allowedOnly(offers: RemoteOffer[]): Promise<RemoteOffer[]> {
  const allowed = new Map<string, boolean>();
  for (const domain of new Set(offers.map((offer) => offer.domain))) allowed.set(domain, await isDomainAllowed(domain));
  return offers.filter((offer) => allowed.get(offer.domain));
}

// Current offers of the remote accounts a person follows (for the dashboard)
export async function findRemoteOffersOfFollowed(userId: number): Promise<(RemoteOffer & { actor_id: number })[]> {
  const offers = await sql<(RemoteOffer & { actor_id: number })[]>`
    SELECT remote_offers.id, ap_id, remote_offers.domain, remote_offers.url, title, description, category,
           price, is_free, place_name, ends_at, image_url, remote_offers.actor_id,
           ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon, remote_actors.name AS provider_name, remote_actors.username || '@' || remote_actors.domain AS provider_handle
    FROM remote_offers JOIN remote_actors ON remote_actors.id = remote_offers.actor_id
    WHERE ends_at > now()
      AND remote_offers.actor_id IN (SELECT actor_id FROM remote_follows WHERE user_id = ${userId} AND accepted)
    ORDER BY published DESC
    LIMIT 200
  `;
  return (await allowedOnly(offers)) as (RemoteOffer & { actor_id: number })[];
}

// Visible remote offers for the map, with the same filters as local ones.
// Filter groups (badges) do not exist for remote offers, so they exclude all.
export async function findRemoteOffersOnMap(filter: MapFilter, viewerId: number | null): Promise<RemoteOffer[]> {
  if (filter.filterGroups && filter.filterGroups.length > 0) return [];
  const pattern = filter.search ? likePattern(filter.search) : '';
  const matchingCategories = filter.search ? categoriesMatching(filter.search) : [];
  const offers = await sql<RemoteOffer[]>`
    SELECT remote_offers.id, ap_id, remote_offers.domain, remote_offers.url, title, description, category,
           price, is_free, place_name, ends_at, image_url,
           ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon,
           remote_actors.name AS provider_name, remote_actors.username || '@' || remote_actors.domain AS provider_handle
    FROM remote_offers JOIN remote_actors ON remote_actors.id = remote_offers.actor_id
    WHERE ends_at > now() AND ${visibleTo(viewerId)}
      ${filter.bbox
        ? sql`AND location && ST_MakeEnvelope(${filter.bbox[0]}, ${filter.bbox[1]}, ${filter.bbox[2]}, ${filter.bbox[3]}, 4326)::geography`
        : sql``}
      ${filter.categories && filter.categories.length > 0 ? sql`AND category IN ${sql(filter.categories)}` : sql``}
      ${filter.freeOnly ? sql`AND is_free` : sql``}
      ${filter.search
        ? sql`AND (suchform(title) LIKE suchform(${pattern}) OR suchform(description) LIKE suchform(${pattern})
               OR suchform(remote_actors.name) LIKE suchform(${pattern})
               ${matchingCategories.length > 0 ? sql`OR category IN ${sql(matchingCategories)}` : sql``})`
        : sql``}
    ORDER BY published DESC
    LIMIT 500
  `;
  return allowedOnly(offers);
}

// One visible offer of another server, for writing to its provider
export async function findRemoteOffer(id: number, viewerId: number): Promise<(RemoteOffer & { actor_id: number }) | undefined> {
  const offers = await sql<(RemoteOffer & { actor_id: number })[]>`
    SELECT remote_offers.id, ap_id, remote_offers.domain, remote_offers.url, title, description, category,
           price, is_free, place_name, ends_at, image_url, remote_offers.actor_id,
           ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon, remote_actors.name AS provider_name, remote_actors.username || '@' || remote_actors.domain AS provider_handle
    FROM remote_offers JOIN remote_actors ON remote_actors.id = remote_offers.actor_id
    WHERE remote_offers.id = ${id} AND ends_at > now() AND ${visibleTo(viewerId)}
  `;
  return (await allowedOnly(offers))[0] as (RemoteOffer & { actor_id: number }) | undefined;
}
