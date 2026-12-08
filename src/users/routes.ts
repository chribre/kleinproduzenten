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
import { getOwnProfile, getProfile, parseProfileForm, updateProfile } from './profile.ts';

export const userRoutes = new Hono();

// Gültige Benutzernamen (wie in der Datenbank): 3–30 Zeichen a–z, 0–9, _
const USERNAME = '[a-z0-9_]{3,30}';

userRoutes.get('/profil', requireUser, async (c) => {
  const user = c.get('user')!;
  const profile = (await getOwnProfile(user.id))!;
  const values = {
    display_name: profile.display_name,
    bio: profile.bio,
    availability: profile.availability,
    place_name: profile.place_name,
    lat: profile.exact_lat === null ? '' : String(profile.exact_lat),
    lon: profile.exact_lon === null ? '' : String(profile.exact_lon),
    exact_public: profile.location_is_exact_public ? 'on' : '',
  };
  return c.html(layout({ title: 'Mein Profil', user, head: mapHead, body: profileForm(values, []) }));
});

userRoutes.post('/profil', requireUser, async (c) => {
  const user = c.get('user')!;
  const form = (await c.req.parseBody()) as Record<string, string>;
  const result = parseProfileForm(form);
  if (!result.ok) {
    return c.html(layout({ title: 'Mein Profil', user, head: mapHead, body: profileForm(form, result.errors) }), 400);
  }
  await updateProfile(user.id, result.value);
  return c.redirect(`/${user.username}`);
});

// Anbieterseite
userRoutes.get(`/:username{${USERNAME}}`, async (c) => {
  const user = c.get('user');
  const profile = await getProfile(c.req.param('username'));
  if (!profile) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);

  const offers = await findActiveOffersOfUsername(profile.username);
  return c.html(
    layout({
      title: profile.display_name,
      user,
      head: mapHead,
      body: profilePage(profile, offers, user?.id === profile.id),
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
