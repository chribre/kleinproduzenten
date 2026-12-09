// Anbieterprofile: lesen, prüfen und speichern.
//
// Ein Profil gehört zu genau einem Konto (Tabelle users). Öffentlich sichtbar
// sind Name, Bild, Beschreibung, Verfügbarkeitszeiten und der ungefähre Ort.

import { userBadgesJson, type BadgeLabel } from '../badges/repository.ts';
import { sql } from '../db.ts';
import { coarsen, isValidPoint, type Point } from '../offers/location.ts';

export type Profile = {
  id: number;
  username: string;
  display_name: string;
  bio: string;
  availability: string;
  place_name: string;
  lat: number | null; // öffentlicher Ort (vergröbert oder freigegeben)
  lon: number | null;
  location_is_exact_public: boolean;
  avatar_path: string | null;
  website: string;
  account_type: 'privat' | 'gewerblich'; // Garten/Hobby oder Hof/Betrieb
  badges: BadgeLabel[]; // Auszeichnungen (siehe src/badges)
};

export async function getProfile(username: string): Promise<Profile | undefined> {
  const rows = await sql<Profile[]>`
    SELECT id, username, display_name, bio, availability, place_name,
           ST_Y(location_public::geometry) AS lat, ST_X(location_public::geometry) AS lon,
           location_is_exact_public, avatar_path, website, account_type,
           ${userBadgesJson} AS badges
    FROM users WHERE username = ${username} AND status = 'active' -- gesperrte und noch nicht freigegebene Konten sind unsichtbar
  `;
  return rows[0];
}

// Für das Bearbeiten: dazu der genaue Ort, den nur die Person selbst sieht
export async function getOwnProfile(userId: number) {
  const rows = await sql<(Profile & { exact_lat: number | null; exact_lon: number | null })[]>`
    SELECT id, username, display_name, bio, availability, place_name,
           ST_Y(location_public::geometry) AS lat, ST_X(location_public::geometry) AS lon,
           ST_Y(location_exact::geometry) AS exact_lat, ST_X(location_exact::geometry) AS exact_lon,
           location_is_exact_public, avatar_path, website, account_type, '[]'::json AS badges
    FROM users WHERE id = ${userId}
  `;
  return rows[0];
}

export type ProfileInput = {
  displayName: string;
  bio: string;
  availability: string;
  placeName: string;
  location: Point | null; // null = kein Ort (nur bei alten Konten; Formulare verlangen einen)
  locationIsExactPublic: boolean;
  website?: string; // eigene Webseite (leer = keine); fehlt das Feld, bleibt die alte
  accountType?: 'privat' | 'gewerblich'; // fehlt das Feld, bleibt die alte
};

export function parseProfileForm(form: Record<string, string>):
  | { ok: true; value: ProfileInput }
  | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const text = (name: string) => (form[name] ?? '').trim();

  const displayName = text('display_name');
  if (displayName.length < 2 || displayName.length > 60) errors.push('Der Name muss 2 bis 60 Zeichen lang sein.');

  const bio = text('bio');
  if (bio.length > 2000) errors.push('Die Beschreibung darf höchstens 2000 Zeichen lang sein.');

  const availability = text('availability');
  if (availability.length > 300) errors.push('Die Verfügbarkeitszeiten dürfen höchstens 300 Zeichen lang sein.');

  const placeName = text('place_name');
  if (placeName.length > 100) errors.push('Die Ortsangabe darf höchstens 100 Zeichen lang sein.');

  // Webseite: freiwillig; ohne http(s):// davor ergänzen wir https://
  let website = text('website');
  if (website !== '' && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website !== '' && (website.length > 200 || !URL.canParse(website))) {
    errors.push('Die Webseite sieht nicht wie eine Adresse aus (z. B. www.mein-hof.de).');
  }

  // Der Standort ist Pflicht (die Seite arbeitet mit einer Karte)
  const location: Point = { lat: Number(text('lat')), lon: Number(text('lon')) };
  if (text('lat') === '' || text('lon') === '' || !isValidPoint(location)) {
    errors.push('Bitte tippe auf der Karte auf deinen Standort.');
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      displayName, bio, availability, placeName, location, locationIsExactPublic: form['exact_public'] === 'on', website,
      accountType: form['account_type'] === 'gewerblich' ? 'gewerblich' : form['account_type'] === 'privat' ? 'privat' : undefined,
    },
  };
}

export async function updateProfile(userId: number, input: ProfileInput): Promise<void> {
  // Wie bei Angeboten: öffentlich nur der vergröberte Punkt, außer freigegeben
  const exact = input.location;
  const shown = exact && !input.locationIsExactPublic ? coarsen(exact) : exact;
  const toWkt = (p: Point | null) => (p ? `SRID=4326;POINT(${p.lon} ${p.lat})` : null);

  await sql`
    UPDATE users SET
      display_name = ${input.displayName},
      bio = ${input.bio},
      availability = ${input.availability},
      place_name = ${input.placeName},
      location_exact = ${toWkt(exact)},
      location_public = ${toWkt(shown)},
      location_is_exact_public = ${input.locationIsExactPublic},
      website = COALESCE(${input.website ?? null}, website),
      account_type = COALESCE(${input.accountType ?? null}, account_type)
    WHERE id = ${userId}
  `;
}

// ---------------------------------------------------------------------------
// Profilbild und Bildergalerie
//
// In der Datenbank steht nur der Dateiname. Die Datei selbst speichert
// bzw. löscht src/uploads.ts.

export const MAX_GALLERY_IMAGES = 12;

export type GalleryImage = { id: number; path: string };

// Setzt ein neues Profilbild (oder null = keins) und gibt das alte zurück,
// damit die alte Datei gelöscht werden kann.
export async function setAvatar(userId: number, path: string | null): Promise<string | null> {
  const [old] = await sql<{ avatar_path: string | null }[]>`SELECT avatar_path FROM users WHERE id = ${userId}`;
  await sql`UPDATE users SET avatar_path = ${path} WHERE id = ${userId}`;
  return old?.avatar_path ?? null;
}

export async function listGallery(userId: number): Promise<GalleryImage[]> {
  return sql<GalleryImage[]>`
    SELECT id, path FROM profile_images WHERE user_id = ${userId} ORDER BY created_at, id
  `;
}

export async function addGalleryImage(userId: number, path: string): Promise<void> {
  await sql`INSERT INTO profile_images (user_id, path) VALUES (${userId}, ${path})`;
}

// Löscht nur Bilder, die zu diesem Konto gehören. Gibt die Dateinamen der
// gelöschten Bilder zurück.
export async function removeGalleryImages(userId: number, ids: number[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await sql<{ path: string }[]>`
    DELETE FROM profile_images WHERE user_id = ${userId} AND id IN ${sql(ids)}
    RETURNING path
  `;
  return rows.map((row) => row.path);
}
