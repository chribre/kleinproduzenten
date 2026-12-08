// Anbieterprofile: lesen, prüfen und speichern.
//
// Ein Profil gehört zu genau einem Konto (Tabelle users). Öffentlich sichtbar
// sind Name, Bild, Beschreibung, Verfügbarkeitszeiten und der ungefähre Ort.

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
};

export async function getProfile(username: string): Promise<Profile | undefined> {
  const rows = await sql<Profile[]>`
    SELECT id, username, display_name, bio, availability, place_name,
           ST_Y(location_public::geometry) AS lat, ST_X(location_public::geometry) AS lon,
           location_is_exact_public, avatar_path
    FROM users WHERE username = ${username}
  `;
  return rows[0];
}

// Für das Bearbeiten: dazu der genaue Ort, den nur die Person selbst sieht
export async function getOwnProfile(userId: number) {
  const rows = await sql<(Profile & { exact_lat: number | null; exact_lon: number | null })[]>`
    SELECT id, username, display_name, bio, availability, place_name,
           ST_Y(location_public::geometry) AS lat, ST_X(location_public::geometry) AS lon,
           ST_Y(location_exact::geometry) AS exact_lat, ST_X(location_exact::geometry) AS exact_lon,
           location_is_exact_public, avatar_path
    FROM users WHERE id = ${userId}
  `;
  return rows[0];
}

export type ProfileInput = {
  displayName: string;
  bio: string;
  availability: string;
  placeName: string;
  location: Point | null; // null = kein Ort angegeben
  locationIsExactPublic: boolean;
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

  // Der Ort ist freiwillig. Wenn einer gesetzt ist, muss er gültig sein.
  let location: Point | null = null;
  if (text('lat') !== '' || text('lon') !== '') {
    location = { lat: Number(text('lat')), lon: Number(text('lon')) };
    if (!isValidPoint(location)) errors.push('Der Ort auf der Karte ist ungültig.');
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { displayName, bio, availability, placeName, location, locationIsExactPublic: form['exact_public'] === 'on' },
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
      location_is_exact_public = ${input.locationIsExactPublic}
    WHERE id = ${userId}
  `;
}
