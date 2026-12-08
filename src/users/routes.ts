// Anbieterseiten und „Mein Profil“.
//
//   GET  /profil              Formular zum Bearbeiten des eigenen Profils
//   POST /profil              Profil speichern
//   GET  /benutzername        öffentliche Anbieterseite
//   GET  /benutzername/11     Angebotsseite
//
// Diese Routen werden in app.ts als letzte eingebunden: /benutzername passt auf
// fast jede Adresse, deshalb kommen alle festen Seiten (/anmelden usw.) vorher dran.

import { Hono } from 'hono';
import { requireUser } from '../auth/sessions.ts';
import { layout, notFound } from '../views/layout.ts';
import { mapHead, offerDetail } from '../views/offers.ts';
import { profileForm, profilePage } from '../views/profile.ts';
import { findActiveOffersOfUsername, getOffer } from '../offers/repository.ts';
import {
  MAX_GALLERY_IMAGES,
  addGalleryImage,
  getOwnProfile,
  getProfile,
  listGallery,
  parseProfileForm,
  removeGalleryImages,
  setAvatar,
  updateProfile,
} from './profile.ts';
import { deleteImage, filesFrom, saveImage } from '../uploads.ts';

export const userRoutes = new Hono();

// Gültige Benutzernamen (wie in der Datenbank): 3–30 Zeichen a–z, 0–9, _
const USERNAME = '[a-z0-9_]{3,30}';

// Formularwerte aus dem gespeicherten Profil
async function profileValues(userId: number) {
  const profile = (await getOwnProfile(userId))!;
  return {
    display_name: profile.display_name,
    bio: profile.bio,
    availability: profile.availability,
    place_name: profile.place_name,
    lat: profile.exact_lat === null ? '' : String(profile.exact_lat),
    lon: profile.exact_lon === null ? '' : String(profile.exact_lon),
    exact_public: profile.location_is_exact_public ? 'on' : '',
  };
}

// Die Bilder, die das Formular anzeigt (Profilbild und Galerie)
async function profileImages(userId: number) {
  const profile = (await getOwnProfile(userId))!;
  return { avatar: profile.avatar_path, gallery: await listGallery(userId) };
}

userRoutes.get('/profil', requireUser, async (c) => {
  const user = c.get('user')!;
  const body = profileForm(await profileValues(user.id), [], await profileImages(user.id));
  return c.html(layout({ title: 'Mein Profil', user, head: mapHead, body }));
});

userRoutes.post('/profil', requireUser, async (c) => {
  const user = c.get('user')!;

  // Das Formular enthält Text und Dateien. "all: true" liefert Felder, die
  // mehrfach vorkommen (mehrere Galeriebilder, mehrere Häkchen), als Liste.
  const form = await c.req.parseBody({ all: true });

  // Nur die Textfelder für die Prüfung der Profilangaben
  const text: Record<string, string> = {};
  for (const [name, value] of Object.entries(form)) {
    if (typeof value === 'string') text[name] = value;
  }
  const result = parseProfileForm(text);
  const errors = result.ok ? [] : [...result.errors];

  // Welche Bilder sollen weg, welche kommen dazu?
  const removeIds = [form['remove_image'] ?? []].flat().map(Number).filter(Number.isInteger);
  const newAvatar = filesFrom(form['avatar'])[0];
  const newGallery = filesFrom(form['gallery']);
  const existing = await listGallery(user.id);
  const remaining = existing.filter((image) => !removeIds.includes(image.id)).length;
  if (remaining + newGallery.length > MAX_GALLERY_IMAGES) {
    errors.push(`Die Galerie kann höchstens ${MAX_GALLERY_IMAGES} Bilder enthalten.`);
  }

  // Neue Bilder prüfen und speichern. Geht eins schief, werden die schon
  // gespeicherten wieder gelöscht und nichts wird übernommen.
  const saved: string[] = [];
  if (errors.length === 0) {
    for (const file of newAvatar ? [newAvatar, ...newGallery] : newGallery) {
      const upload = await saveImage(file);
      if (upload.ok) saved.push(upload.path);
      else errors.push(upload.error);
    }
  }

  if (errors.length > 0 || !result.ok) {
    for (const path of saved) await deleteImage(path);
    const body = profileForm(text, errors, await profileImages(user.id));
    return c.html(layout({ title: 'Mein Profil', user, head: mapHead, body }), 400);
  }

  // Alles in Ordnung: Angaben speichern, dann die Bilder
  await updateProfile(user.id, result.value);

  if (newAvatar) {
    const old = await setAvatar(user.id, saved.shift()!);
    if (old) await deleteImage(old);
  } else if (form['remove_avatar'] === 'on') {
    const old = await setAvatar(user.id, null);
    if (old) await deleteImage(old);
  }

  for (const path of await removeGalleryImages(user.id, removeIds)) await deleteImage(path);
  for (const path of saved) await addGalleryImage(user.id, path);

  return c.redirect(`/${user.username}`);
});

// Anbieterseite
userRoutes.get(`/:username{${USERNAME}}`, async (c) => {
  const user = c.get('user');
  const profile = await getProfile(c.req.param('username'));
  if (!profile) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);

  const offers = await findActiveOffersOfUsername(profile.username);
  const gallery = await listGallery(profile.id);
  return c.html(
    layout({
      title: profile.display_name,
      user,
      head: mapHead,
      body: profilePage({ profile, offers, gallery, viewer: user }),
    }),
  );
});

// Angebotsseite
userRoutes.get(`/:username{${USERNAME}}/:id{[0-9]+}`, async (c) => {
  const user = c.get('user');
  const offer = await getOffer(Number(c.req.param('id')));
  const isOwner = user?.id === offer?.user_id;

  // Das Angebot muss zum Anbieter in der Adresse gehören.
  // Abgelaufene oder vergebene Angebote sehen nur die Anbietenden selbst.
  if (!offer || offer.username !== c.req.param('username') || (!offer.is_active && !isOwner)) {
    return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  }

  return c.html(layout({ title: offer.title, user, head: mapHead, body: offerDetail(offer, isOwner, user !== null) }));
});
