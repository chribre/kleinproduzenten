// Database access for offers.
//
// Every SQL query that reads or writes offers lives here. The routes
// (routes.ts) only call these functions and contain no SQL themselves.

import { badgeIsShown, userBadgesJson, type BadgeLabel } from '../badges/repository.ts';
import { PERMANENT_DAYS } from './validation.ts';
import { categoriesMatching, likePattern } from './search.ts';
import { sql } from '../db.ts';
import { coarsen } from './location.ts';
import type { OfferInput } from './validation.ts';
import { offerVisibleTo } from '../groups/repository.ts';

// An offer as the pages show it. The exact location is deliberately NOT
// included, unless the provider made it public.
export type Offer = {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar_path: string | null; // provider's profile picture
  title: string;
  description: string;
  category: string;
  quantity: string | null;
  unit: string | null;
  price_type: 'vb' | 'fixed' | 'free';
  price_cents: number | null;
  price_per_unit: boolean;
  lat: number;
  lon: number;
  location_is_exact_public: boolean;
  place_name: string;
  pickup_info: string;
  starts_at: Date;
  ends_at: Date;
  ask_before_expiry: boolean;
  is_permanent: boolean; // permanent offer (see migrations/001_schema.sql)
  season_start: number | null;
  season_end: number | null;
  in_season: boolean;
  provider_badges: BadgeLabel[]; // badges of the provider (they apply to all their offers)
  status: 'active' | 'taken';
  is_active: boolean;
  hidden: boolean; // hidden by moderation
  image_path: string | null;
  group_id: number | null; // only for this group (never federated); null = for everyone
  group_name: string | null;
  provider_offer_count: number; // public offers of the provider visible right now
  product_id: number | null; // product from the product list (see src/products/), for the season bar
  product_name: string | null;
  season_months: number[] | null; // months the product is in season; empty = all year
  created_at: Date;
};

// Column list shared by several queries.
// ST_Y and ST_X read latitude and longitude from the stored point.
export const offerColumns = sql`
  offers.id, offers.user_id, users.username, users.display_name, users.avatar_path,
  offers.title, offers.description, offers.category,
  offers.quantity, offers.unit,
  offers.price_type, offers.price_cents, offers.price_per_unit,
  ST_Y(offers.location_public::geometry) AS lat,
  ST_X(offers.location_public::geometry) AS lon,
  offers.location_is_exact_public, offers.place_name, offers.pickup_info,
  offers.starts_at, offers.ends_at, offers.ask_before_expiry, offers.status,
  offers.is_permanent, offers.season_start, offers.season_end,
  in_saison(offers.season_start, offers.season_end) AS in_season,
  ${userBadgesJson} AS provider_badges,
  -- visible: active, within its time span and season, not hidden, account not blocked
  (offers.status = 'active' AND offers.starts_at <= now() AND offers.ends_at > now()
      AND in_saison(offers.season_start, offers.season_end)
    AND NOT offers.hidden AND users.status = 'active') AS is_active,
  offers.hidden,
  offers.image_path,
  offers.group_id,
  (SELECT name FROM groups WHERE groups.id = offers.group_id) AS group_name,
  (SELECT count(*)::int FROM offers AS other
    WHERE other.user_id = offers.user_id AND other.group_id IS NULL AND NOT other.hidden
      AND other.status = 'active' AND other.starts_at <= now() AND other.ends_at > now()
      AND in_saison(other.season_start, other.season_end)) AS provider_offer_count,
  offers.product_id,
  (SELECT name FROM products WHERE products.id = offers.product_id) AS product_name,
  (SELECT months FROM products WHERE products.id = offers.product_id) AS season_months,
  offers.created_at
`;

// The public point: the exact one (only if allowed) or the coarsened one.
function publicPoint(input: OfferInput) {
  return input.locationIsExactPublic ? input.location : coarsen(input.location);
}

// PostGIS expects points as "POINT(lon lat)", longitude first.
function toWkt(point: { lat: number; lon: number }): string {
  return `SRID=4326;POINT(${point.lon} ${point.lat})`;
}

export async function createOffer(userId: number, input: OfferInput): Promise<number> {
  const rows = await sql<{ id: number }[]>`
    INSERT INTO offers (
      user_id, title, description, category, quantity, unit,
      price_type, price_cents, price_per_unit,
      location_exact, location_public, location_is_exact_public, place_name, pickup_info,
      ends_at, ask_before_expiry, is_permanent, season_start, season_end
    ) VALUES (
      ${userId}, ${input.title}, ${input.description}, ${input.category}, ${input.quantity}, ${input.unit},
      ${input.priceType}, ${input.priceCents}, ${input.pricePerUnit},
      ${toWkt(input.location)}, ${toWkt(publicPoint(input))}, ${input.locationIsExactPublic},
      ${input.placeName}, ${input.pickupInfo},
      now() + make_interval(days => ${input.durationDays}), ${input.askBeforeExpiry},
      ${input.isPermanent}, ${input.seasonStart}, ${input.seasonEnd}
    )
    RETURNING id
  `;
  return rows[0]!.id;
}

// Editing keeps the end date; extendOffer() changes it.
// Except permanent offers: editing counts as "still available" and the season may change.
export async function updateOffer(offerId: number, userId: number, input: OfferInput): Promise<void> {
  await sql`
    UPDATE offers SET
      title = ${input.title}, description = ${input.description}, category = ${input.category},
      quantity = ${input.quantity}, unit = ${input.unit},
      price_type = ${input.priceType}, price_cents = ${input.priceCents}, price_per_unit = ${input.pricePerUnit},
      location_exact = ${toWkt(input.location)}, location_public = ${toWkt(publicPoint(input))},
      location_is_exact_public = ${input.locationIsExactPublic},
      place_name = ${input.placeName}, pickup_info = ${input.pickupInfo},
      ask_before_expiry = ${input.askBeforeExpiry},
      season_start = CASE WHEN is_permanent THEN ${input.seasonStart}::smallint END,
      season_end = CASE WHEN is_permanent THEN ${input.seasonEnd}::smallint END,
      ends_at = CASE WHEN is_permanent THEN now() + make_interval(days => ${PERMANENT_DAYS}) ELSE ends_at END,
      updated_at = now()
    WHERE id = ${offerId} AND user_id = ${userId}
  `;
}

// Confirm a permanent offer ("still available"): visible for another 90 days, even if paused
export async function confirmPermanentOffer(offerId: number, userId: number): Promise<void> {
  await sql`
    UPDATE offers SET
      ends_at = now() + make_interval(days => ${PERMANENT_DAYS}),
      status = 'active',
      updated_at = now()
    WHERE id = ${offerId} AND user_id = ${userId} AND is_permanent
  `;
}

export async function getOffer(offerId: number): Promise<Offer | undefined> {
  const rows = await sql<Offer[]>`
    SELECT ${offerColumns}
    FROM offers JOIN users ON users.id = offers.user_id
    WHERE offers.id = ${offerId}
  `;
  return rows[0];
}

// Only the owner gets the exact location (e.g. when editing).
export async function getExactLocation(offerId: number, userId: number) {
  const rows = await sql<{ lat: number; lon: number }[]>`
    SELECT ST_Y(location_exact::geometry) AS lat, ST_X(location_exact::geometry) AS lon
    FROM offers WHERE id = ${offerId} AND user_id = ${userId}
  `;
  return rows[0];
}

export type MapFilter = {
  // Map area: west, south, east, north (degrees). Without it, search everywhere.
  bbox?: [number, number, number, number];
  categories?: string[]; // only these categories (empty or missing = all)
  freeOnly?: boolean;
  // only offers with a badge from these filter groups (e.g. "Bio"),
  // on the offer itself or on the provider
  filterGroups?: string[];
  // search term: matches title, description, provider name, category or badge
  search?: string;
  // only offers of these groups' members (public ones and those for these groups)
  groupIds?: number[];
};

// Order of the offer list in the side panel:
//   1. new offers (at most NEW_DAYS old), newest first
//   2. ending soon (within ENDING_DAYS), soonest first
//   3. everything else, newest first
const NEW_DAYS = 3;
const ENDING_DAYS = 3;

// Group 1, 2 or 3 (see above) of an offer
const listGroup = sql`CASE
    WHEN offers.created_at > now() - make_interval(days => ${NEW_DAYS}) THEN 1
    WHEN offers.ends_at < now() + make_interval(days => ${ENDING_DAYS}) THEN 2
    ELSE 3
  END`;

// Within a group: new and other offers by age, ending ones by end date
const listOrder = sql`${listGroup},
  CASE WHEN ${listGroup} = 2 THEN offers.ends_at END ASC,
  offers.created_at DESC`;

// All active offers in the visible map area.
//
// So that one big farm cannot fill the whole list, offers are interleaved:
// first the best offer of every provider (by the order above), then the
// second best of every provider, and so on. With only a few providers in
// the area, several offers per provider still end up near the top.
//
// "runde" (round) numbers the offers of each provider (1 = their best).
// viewerId: the signed-in person (group-only offers), null for everyone else.
export async function findOffersOnMap(filter: MapFilter, viewerId: number | null): Promise<Offer[]> {
  return sql<Offer[]>`
    SELECT ${offerColumns},
      row_number() OVER (PARTITION BY offers.user_id ORDER BY ${listOrder}) AS runde
    FROM offers JOIN users ON users.id = offers.user_id
    WHERE offers.status = 'active' AND NOT offers.hidden AND users.status = 'active'
      AND offers.starts_at <= now()
      AND offers.ends_at > now()
      AND in_saison(offers.season_start, offers.season_end)
      AND ${offerVisibleTo(viewerId)}
      ${filter.groupIds
        ? sql`AND offers.user_id IN (SELECT user_id FROM group_members WHERE group_id IN ${sql(filter.groupIds)} AND accepted)
              AND (offers.group_id IS NULL OR offers.group_id IN ${sql(filter.groupIds)})`
        : sql``}
      ${filter.bbox
        ? sql`AND offers.location_public && ST_MakeEnvelope(${filter.bbox[0]}, ${filter.bbox[1]}, ${filter.bbox[2]}, ${filter.bbox[3]}, 4326)::geography`
        : sql``}
      ${filter.categories && filter.categories.length > 0 ? sql`AND offers.category IN ${sql(filter.categories)}` : sql``}
      ${filter.freeOnly ? sql`AND offers.price_type = 'free'` : sql``}
      ${filter.filterGroups && filter.filterGroups.length > 0 ? filterGroupCondition(filter.filterGroups) : sql``}
      ${filter.search ? searchCondition(filter.search) : sql``}
    ORDER BY runde, ${listOrder}
    LIMIT 500
  `;
}

// The provider has a shown badge from one of the filter groups
function filterGroupCondition(groups: string[]) {
  return sql`AND EXISTS (
    SELECT 1 FROM badges
    WHERE badges.filter_group IN ${sql(groups)}
      AND badges.id IN (SELECT badge_id FROM user_badges WHERE user_id = offers.user_id AND ${badgeIsShown})
  )`;
}

// Search condition: title, description, provider name, username, category
// or a shown badge of the provider (e.g. "Bioland") matches.
// suchform() (migrations/001_schema.sql) makes the search tolerant of umlauts.
function searchCondition(search: string) {
  const pattern = likePattern(search);
  const matchingCategories = categoriesMatching(search);
  return sql`AND (
    suchform(offers.title) LIKE suchform(${pattern})
    OR suchform(offers.description) LIKE suchform(${pattern})
    OR suchform(users.display_name) LIKE suchform(${pattern})
    OR suchform(users.username) LIKE suchform(${pattern})
    ${matchingCategories.length > 0 ? sql`OR offers.category IN ${sql(matchingCategories)}` : sql``}
    OR EXISTS (
      SELECT 1 FROM badges
      WHERE suchform(badges.name) LIKE suchform(${pattern})
        AND badges.id IN (SELECT badge_id FROM user_badges WHERE user_id = offers.user_id AND ${badgeIsShown})
    )
  )`;
}

// Providers whose name matches the search (shown above the offer list)
export async function findProvidersMatching(search: string) {
  const pattern = likePattern(search);
  return sql<{ username: string; display_name: string }[]>`
    SELECT username, display_name FROM users
    WHERE status = 'active'
      AND (suchform(display_name) LIKE suchform(${pattern}) OR suchform(username) LIKE suchform(${pattern}))
    ORDER BY display_name
    LIMIT 5
  `;
}

// All active offers of one provider (side panel "all offers of …").
export async function findActiveOffersOfUsername(username: string, viewerId: number | null): Promise<Offer[]> {
  return sql<Offer[]>`
    SELECT ${offerColumns}
    FROM offers JOIN users ON users.id = offers.user_id
    WHERE users.username = ${username}
      AND offers.status = 'active' AND NOT offers.hidden AND users.status = 'active'
      AND offers.starts_at <= now()
      AND offers.ends_at > now()
      AND in_saison(offers.season_start, offers.season_end)
      AND ${offerVisibleTo(viewerId)}
    ORDER BY ${listOrder}
    LIMIT 500
  `;
}

// All offers of an account, including expired and taken ones.
export async function findOffersOfUser(userId: number): Promise<Offer[]> {
  return sql<Offer[]>`
    SELECT ${offerColumns}
    FROM offers JOIN users ON users.id = offers.user_id
    WHERE offers.user_id = ${userId}
    -- Active first, the ones ending soonest on top;
    -- then expired and taken ones, most recently ended on top.
    ORDER BY (offers.status = 'active' AND offers.ends_at > now()) DESC,
             CASE WHEN offers.status = 'active' AND offers.ends_at > now() THEN offers.ends_at END ASC,
             offers.ends_at DESC
  `;
}

// Who sees the offer: everyone (null) or only one group
export async function setOfferGroup(offerId: number, userId: number, groupId: number | null): Promise<void> {
  await sql`UPDATE offers SET group_id = ${groupId} WHERE id = ${offerId} AND user_id = ${userId}`;
}

// Which product the offer is (null = none)
export async function setOfferProduct(offerId: number, userId: number, productId: number | null): Promise<void> {
  await sql`UPDATE offers SET product_id = ${productId} WHERE id = ${offerId} AND user_id = ${userId}`;
}

// Extend from now (or from the old end, if that is still in the future).
// A taken offer becomes active again.
export async function extendOffer(offerId: number, userId: number, days: number): Promise<void> {
  await sql`
    UPDATE offers SET
      ends_at = GREATEST(ends_at, now()) + make_interval(days => ${days}),
      status = 'active',
      updated_at = now()
    WHERE id = ${offerId} AND user_id = ${userId}
  `;
}

export async function markTaken(offerId: number, userId: number): Promise<void> {
  await sql`
    UPDATE offers SET status = 'taken', updated_at = now()
    WHERE id = ${offerId} AND user_id = ${userId}
  `;
}

// Returns the photo's file name (if any), so the file can be deleted.
export async function deleteOffer(offerId: number, userId: number): Promise<string | null> {
  const rows = await sql<{ image_path: string | null }[]>`
    DELETE FROM offers WHERE id = ${offerId} AND user_id = ${userId} RETURNING image_path
  `;
  return rows[0]?.image_path ?? null;
}

// Set the photo (or remove it with null). Returns the previous photo.
export async function setOfferImage(offerId: number, userId: number, path: string | null): Promise<string | null> {
  const [old] = await sql<{ image_path: string | null }[]>`
    SELECT image_path FROM offers WHERE id = ${offerId} AND user_id = ${userId}
  `;
  if (!old) return null;
  await sql`UPDATE offers SET image_path = ${path} WHERE id = ${offerId} AND user_id = ${userId}`;
  return old.image_path;
}
