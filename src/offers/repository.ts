// Datenbankzugriffe für Angebote.
//
// Hier steht jede SQL-Abfrage, die Angebote liest oder schreibt. Die Seiten
// (routes.ts) rufen nur diese Funktionen auf und enthalten selbst kein SQL.

import { offerBadgesJson, userBadgesJson, type BadgeLabel } from '../badges/repository.ts';
import { PERMANENT_DAYS } from './validation.ts';
import { categoriesMatching, likePattern } from './search.ts';
import { sql } from '../db.ts';
import { coarsen } from './location.ts';
import type { OfferInput } from './validation.ts';

// Ein Angebot, wie es die Seiten anzeigen. Der genaue Ort ist absichtlich
// NICHT dabei, außer die Anbietenden haben ihn freigegeben.
export type Offer = {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar_path: string | null; // Profilbild der anbietenden Person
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
  is_permanent: boolean; // Dauerangebot (siehe migrations/009_dauerangebote.sql)
  season_start: number | null;
  season_end: number | null;
  in_season: boolean;
  badges: BadgeLabel[]; // Auszeichnungen des Angebots
  provider_badges: BadgeLabel[]; // Auszeichnungen der anbietenden Person
  status: 'active' | 'taken';
  is_active: boolean;
  hidden: boolean; // von Admins ausgeblendet
  image_path: string | null;
  created_at: Date;
};

// Diese Spaltenliste brauchen mehrere Abfragen, deshalb steht sie einmal hier.
// ST_Y und ST_X holen Breite und Länge aus dem gespeicherten Punkt.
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
  ${offerBadgesJson} AS badges,
  ${userBadgesJson} AS provider_badges,
  -- sichtbar: aktiv, im Zeitraum, nicht von Admins ausgeblendet, Konto nicht gesperrt
  (offers.status = 'active' AND offers.starts_at <= now() AND offers.ends_at > now()
      AND in_saison(offers.season_start, offers.season_end)
    AND in_saison(offers.season_start, offers.season_end)
    AND NOT offers.hidden AND users.status = 'active') AS is_active,
  offers.hidden,
  offers.image_path,
  offers.created_at
`;

// Welcher Punkt öffentlich gezeigt wird: der genaue (nur wenn freigegeben) oder der vergröberte.
function publicPoint(input: OfferInput) {
  return input.locationIsExactPublic ? input.location : coarsen(input.location);
}

// PostGIS erwartet Punkte als "POINT(Länge Breite)", Länge zuerst.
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

// Beim Bearbeiten bleibt die Laufzeit unverändert; dafür gibt es extendOffer().
// Ausnahme Dauerangebote: Bearbeiten zählt als „gibt es noch“ und die Saison kann sich ändern.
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

// Dauerangebot bestätigen („Gibt es noch“): wieder 90 Tage sichtbar, auch wenn es schon pausiert war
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

// Den genauen Ort bekommen nur die Anbietenden selbst zu sehen (z. B. beim Bearbeiten).
export async function getExactLocation(offerId: number, userId: number) {
  const rows = await sql<{ lat: number; lon: number }[]>`
    SELECT ST_Y(location_exact::geometry) AS lat, ST_X(location_exact::geometry) AS lon
    FROM offers WHERE id = ${offerId} AND user_id = ${userId}
  `;
  return rows[0];
}

export type MapFilter = {
  // Kartenausschnitt: west, süd, ost, nord (in Grad). Fehlt er, wird überall gesucht.
  bbox?: [number, number, number, number];
  categories?: string[]; // nur diese Kategorien (leer oder fehlend = alle)
  freeOnly?: boolean;
  // nur Angebote mit einer Auszeichnung aus diesen Filtergruppen (z. B. „Bio“),
  // am Angebot selbst oder am Anbieter
  filterGroups?: string[];
  // Suchbegriff: passt zu Titel, Beschreibung, Anbietername oder Kategoriename
  search?: string;
};

// Reihenfolge der Angebotsliste in der Seitenleiste (Wunsch von Christian):
//   1. neue Angebote (höchstens NEW_DAYS Tage alt), neueste zuerst
//   2. bald endende (in weniger als ENDING_DAYS Tagen), die zuerst endenden oben
//   3. alle übrigen, neueste zuerst
const NEW_DAYS = 3;
const ENDING_DAYS = 3;

// Gruppe 1, 2 oder 3 (siehe oben) für ein Angebot
const listGroup = sql`CASE
    WHEN offers.created_at > now() - make_interval(days => ${NEW_DAYS}) THEN 1
    WHEN offers.ends_at < now() + make_interval(days => ${ENDING_DAYS}) THEN 2
    ELSE 3
  END`;

// Innerhalb einer Gruppe: neue und übrige nach Alter, bald endende nach Ende
const listOrder = sql`${listGroup},
  CASE WHEN ${listGroup} = 2 THEN offers.ends_at END ASC,
  offers.created_at DESC`;

// Alle aktiven Angebote im sichtbaren Kartenausschnitt.
//
// Damit bei einem großen Ausschnitt nicht ein einziger Betrieb die ganze Liste
// füllt, wird reihum sortiert: Zuerst kommt von jedem Anbieter sein bestes
// Angebot (nach der Reihenfolge oben), dann von jedem das zweitbeste usw.
// Sind nur wenige Anbieter im Ausschnitt, stehen dadurch automatisch
// mehrere Angebote pro Anbieter weit oben.
//
// "runde" zählt dafür die Angebote je Anbieter durch (1 = sein bestes).
export async function findOffersOnMap(filter: MapFilter): Promise<Offer[]> {
  return sql<Offer[]>`
    SELECT ${offerColumns},
      row_number() OVER (PARTITION BY offers.user_id ORDER BY ${listOrder}) AS runde
    FROM offers JOIN users ON users.id = offers.user_id
    WHERE offers.status = 'active' AND NOT offers.hidden AND users.status = 'active'
      AND offers.starts_at <= now()
      AND offers.ends_at > now()
      AND in_saison(offers.season_start, offers.season_end)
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

// Angebot hat eine Auszeichnung aus einer der Filtergruppen, selbst oder über den Anbieter
function filterGroupCondition(groups: string[]) {
  return sql`AND EXISTS (
    SELECT 1 FROM badges
    WHERE badges.filter_group IN ${sql(groups)}
      AND (badges.id IN (SELECT badge_id FROM offer_badges WHERE offer_id = offers.id)
        OR badges.id IN (SELECT badge_id FROM user_badges WHERE user_id = offers.user_id))
  )`;
}

// Suchbedingung: Titel, Beschreibung, Anbietername, Benutzername, Kategorie
// oder eine Auszeichnung (z. B. „Bioland“, am Angebot oder am Anbieter) passt.
// suchform() (migrations/008_suche.sql) macht die Suche tolerant bei Umlauten.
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
        AND (badges.id IN (SELECT badge_id FROM offer_badges WHERE offer_id = offers.id)
          OR badges.id IN (SELECT badge_id FROM user_badges WHERE user_id = offers.user_id))
    )
  )`;
}

// Anbieter, deren Name zum Suchbegriff passt (für die Trefferliste über den Angeboten)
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

// Alle aktiven Angebote eines Anbieters (für die Seitenleiste "Alle Angebote von …").
export async function findActiveOffersOfUsername(username: string): Promise<Offer[]> {
  return sql<Offer[]>`
    SELECT ${offerColumns}
    FROM offers JOIN users ON users.id = offers.user_id
    WHERE users.username = ${username}
      AND offers.status = 'active' AND NOT offers.hidden AND users.status = 'active'
      AND offers.starts_at <= now()
      AND offers.ends_at > now()
      AND in_saison(offers.season_start, offers.season_end)
    ORDER BY ${listOrder}
    LIMIT 500
  `;
}

// Alle Angebote eines Kontos, auch abgelaufene und vergebene.
export async function findOffersOfUser(userId: number): Promise<Offer[]> {
  return sql<Offer[]>`
    SELECT ${offerColumns}
    FROM offers JOIN users ON users.id = offers.user_id
    WHERE offers.user_id = ${userId}
    -- Zuerst die aktiven, davon die bald ablaufenden oben;
    -- danach abgelaufene und vergebene, die zuletzt beendeten oben.
    ORDER BY (offers.status = 'active' AND offers.ends_at > now()) DESC,
             CASE WHEN offers.status = 'active' AND offers.ends_at > now() THEN offers.ends_at END ASC,
             offers.ends_at DESC
  `;
}

// Verlängern: ab jetzt (oder ab dem alten Ende, falls das noch in der Zukunft liegt).
// Ein vergebenes Angebot wird dabei wieder aktiv.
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

// Gibt den Dateinamen des Fotos zurück (falls es eins gab), damit die Datei gelöscht werden kann.
export async function deleteOffer(offerId: number, userId: number): Promise<string | null> {
  const rows = await sql<{ image_path: string | null }[]>`
    DELETE FROM offers WHERE id = ${offerId} AND user_id = ${userId} RETURNING image_path
  `;
  return rows[0]?.image_path ?? null;
}

// Foto setzen (oder mit null entfernen). Gibt das bisherige Foto zurück.
export async function setOfferImage(offerId: number, userId: number, path: string | null): Promise<string | null> {
  const [old] = await sql<{ image_path: string | null }[]>`
    SELECT image_path FROM offers WHERE id = ${offerId} AND user_id = ${userId}
  `;
  if (!old) return null;
  await sql`UPDATE offers SET image_path = ${path} WHERE id = ${offerId} AND user_id = ${userId}`;
  return old.image_path;
}
