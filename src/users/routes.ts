// Provider pages, "Meine Seite" (dashboard) and profile editing.
//
//   GET  /uebersicht          dashboard: own offers, messages, followed providers
//   GET  /profil              edit form for the own profile
//   POST /profil              save profile
//   GET  /username            public provider page
//   GET  /username/11         offer page
//   POST /username/folgen     follow (and /entfolgen: unfollow)
//   POST /folgen-extern       follow an account on another instance (@name@domain)
//   POST /folgen-extern/7/entfolgen   stop following it
//
// These routes are mounted last in app.ts: /username matches almost any path,
// so all fixed pages (/anmelden etc.) must come first.

import { unreadWarnings } from '../moderation/repository.ts';
import { badgeIdsFrom, getUserBadgeIds, listBadges, setUserBadges } from '../badges/repository.ts';
import { Hono } from 'hono';
import { requireUser } from '../auth/sessions.ts';
import { layout, notFound } from '../views/layout.ts';
import { mapHead, offerDetail } from '../views/offers.ts';
import { profileForm, profilePage, remoteProfilePage, remoteUnreachable } from '../views/profile.ts';
import { findActiveOffersOfUsername, findOffersOfUser, getOffer } from '../offers/repository.ts';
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
import { findOffersOfFollowed, follow, isFollowing, listFollowed, unfollow } from './follows.ts';
import { listConversations } from '../messages/repository.ts';
import { dashboard } from '../views/dashboard.ts';
import { canSeeOffer, listMyGroups } from '../groups/repository.ts';
import { followRemote, listRemoteFollows, unfollowRemote } from '../federation/follows.ts';
import { findRemoteOffersOfFollowed } from '../federation/remote-offers.ts';
import { loadRemoteProfile } from '../federation/remote-profile.ts';
import { sql } from '../db.ts';
import type { CurrentUser } from '../auth/sessions.ts';

export const userRoutes = new Hono();

// Valid usernames (as in the database): 3–30 characters a–z, 0–9, _
const USERNAME = '[a-z0-9_]{3,30}';

// Dashboard ("Meine Seite"). remoteError/remoteInput: a failed remote follow.
async function dashboardPage(user: CurrentUser, remoteError = '', remoteInput = '') {
  const profile = (await getOwnProfile(user.id))!;
  const body = dashboard({
    user,
    avatarPath: profile.avatar_path,
    ownOffers: await findOffersOfUser(user.id),
    conversations: await listConversations(user.id),
    followed: await listFollowed(user.id),
    followedOffers: await findOffersOfFollowed(user.id),
    remoteFollows: await listRemoteFollows(user.id),
    remoteOffers: await findRemoteOffersOfFollowed(user.id),
    remoteError,
    remoteInput,
    groups: await listMyGroups(user.id),
    warnings: await unreadWarnings(user.id),
  });
  return layout({ title: 'Meine Seite', user, body });
}

userRoutes.get('/uebersicht', requireUser, async (c) => c.html(await dashboardPage(c.get('user')!)));

// Follow someone on another instance. On error the dashboard shows it.
userRoutes.post('/folgen-extern', requireUser, async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const input = String(form['handle'] ?? '').slice(0, 200);
  const error = await followRemote(user, input);
  if (error) return c.html(await dashboardPage(user, error, input), 400);
  return c.redirect('/uebersicht#extern');
});

// Provider on another instance, e.g. /extern/gartenhof@ernte.dorf-b.de,
// fetched live from there. Only for signed-in people.
userRoutes.get('/extern/:handle{[a-zA-Z0-9_.-]+@[a-zA-Z0-9.:-]+}', requireUser, async (c) => {
  const user = c.get('user')!;
  const handle = (c.req.param('handle') ?? '').toLowerCase();
  const profile = await loadRemoteProfile(handle);
  if (!profile) {
    // Not reachable: someone who follows them may unfollow here
    const [followed] = await sql<{ actor_id: number; name: string }[]>`
      SELECT remote_actors.id AS actor_id, remote_actors.name FROM remote_follows
      JOIN remote_actors ON remote_actors.id = remote_follows.actor_id
      WHERE remote_follows.user_id = ${user.id} AND lower(remote_actors.username || '@' || remote_actors.domain) = ${handle}
    `;
    return c.html(layout({ title: 'Nicht erreichbar', user, body: remoteUnreachable(handle, followed ?? null) }), 404);
  }

  // Offers known here (from a follow or a connected instance) get the message form here
  const known = profile.offers.length === 0 ? [] : await sql<{ id: number; ap_id: string }[]>`
    SELECT id, ap_id FROM remote_offers WHERE ap_id IN ${sql(profile.offers.map((offer) => offer.ap_id))}
  `;
  const [followed] = await sql<{ actor_id: number }[]>`
    SELECT remote_follows.actor_id FROM remote_follows JOIN remote_actors ON remote_actors.id = remote_follows.actor_id
    WHERE remote_follows.user_id = ${user.id} AND remote_actors.uri = ${profile.uri}
  `;
  const localIds = new Map(known.map((row) => [row.ap_id, row.id]));
  return c.html(layout({ title: profile.name, user, body: remoteProfilePage(profile, localIds, followed?.actor_id ?? null) }));
});

userRoutes.post('/folgen-extern/:actorId{[0-9]+}/entfolgen', requireUser, async (c) => {
  await unfollowRemote(c.get('user')!, Number(c.req.param('actorId')));
  return c.redirect('/uebersicht#extern');
});

// Follow and unfollow, then back to the provider page.
userRoutes.post(`/:username{${USERNAME}}/folgen`, requireUser, async (c) => {
  const username = c.req.param('username') ?? '';
  const provider = await getProfile(username);
  if (provider) await follow(c.get('user')!.id, provider.id);
  return c.redirect(`/${username}`);
});

userRoutes.post(`/:username{${USERNAME}}/entfolgen`, requireUser, async (c) => {
  const username = c.req.param('username') ?? '';
  const provider = await getProfile(username);
  if (provider) await unfollow(c.get('user')!.id, provider.id);
  return c.redirect(`/${username}`);
});

// Form values from the stored profile
async function profileValues(userId: number) {
  const profile = (await getOwnProfile(userId))!;
  return {
    display_name: profile.display_name,
    bio: profile.bio,
    availability: profile.availability,
    website: profile.website,
    account_type: profile.account_type,
    place_name: profile.place_name,
    lat: profile.exact_lat === null ? '' : String(profile.exact_lat),
    lon: profile.exact_lon === null ? '' : String(profile.exact_lon),
    exact_public: profile.location_is_exact_public ? 'on' : '',
  };
}

// Images shown in the form (profile picture and gallery)
async function profileImages(userId: number) {
  const profile = (await getOwnProfile(userId))!;
  return { avatar: profile.avatar_path, gallery: await listGallery(userId) };
}

userRoutes.get('/profil', requireUser, async (c) => {
  const user = c.get('user')!;
  const badges = { all: await listBadges(), selected: await getUserBadgeIds(user.id) };
  const body = profileForm(await profileValues(user.id), [], await profileImages(user.id), badges);
  return c.html(layout({ title: 'Profil bearbeiten', user, head: mapHead, body }));
});

userRoutes.post('/profil', requireUser, async (c) => {
  const user = c.get('user')!;

  // The form contains text and files. "all: true" returns fields that occur
  // several times (several gallery images, several checkboxes) as a list.
  const form = await c.req.parseBody({ all: true });

  // Only the text fields, for validating the profile data
  const text: Record<string, string> = {};
  for (const [name, value] of Object.entries(form)) {
    if (typeof value === 'string') text[name] = value;
  }
  const result = parseProfileForm(text);
  const errors = result.ok ? [] : [...result.errors];

  // Which images are removed, which are added?
  const removeIds = [form['remove_image'] ?? []].flat().map(Number).filter(Number.isInteger);
  const newAvatar = filesFrom(form['avatar'])[0];
  const newGallery = filesFrom(form['gallery']);
  const existing = await listGallery(user.id);
  const remaining = existing.filter((image) => !removeIds.includes(image.id)).length;
  if (remaining + newGallery.length > MAX_GALLERY_IMAGES) {
    errors.push(`Die Galerie kann höchstens ${MAX_GALLERY_IMAGES} Bilder enthalten.`);
  }

  // Validate and save new images. If one fails, the ones already saved are
  // deleted again and nothing is applied.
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
    const badges = { all: await listBadges(), selected: badgeIdsFrom(form['badge']) };
    const body = profileForm(text, errors, await profileImages(user.id), badges);
    return c.html(layout({ title: 'Profil bearbeiten', user, head: mapHead, body }), 400);
  }

  // All good: save the data, then the images
  await updateProfile(user.id, result.value);
  await setUserBadges(user.id, badgeIdsFrom(form['badge']));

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

// Provider page
userRoutes.get(`/:username{${USERNAME}}`, async (c) => {
  const user = c.get('user');
  const profile = await getProfile(c.req.param('username'));
  if (!profile) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);

  const offers = await findActiveOffersOfUsername(profile.username, user?.id ?? null);
  const gallery = await listGallery(profile.id);
  const following = user ? await isFollowing(user.id, profile.id) : false;
  return c.html(
    layout({
      title: profile.display_name,
      user,
      head: mapHead,
      body: profilePage({ profile, offers, gallery, viewer: user, following }),
    }),
  );
});

// Offer page
userRoutes.get(`/:username{${USERNAME}}/:id{[0-9]+}`, async (c) => {
  const user = c.get('user');
  const offer = await getOffer(Number(c.req.param('id')));
  const isOwner = user?.id === offer?.user_id;

  // The offer must belong to the provider in the URL.
  // Expired or taken offers are visible only to their owner; group-only
  // offers to the group (and to moderation, which has to judge reports).
  const isModeration = user !== null && (user.is_admin || user.is_moderator);
  if (
    !offer || offer.username !== c.req.param('username') || (!offer.is_active && !isOwner) ||
    !(isModeration || (await canSeeOffer(offer, user?.id ?? null)))
  ) {
    return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  }

  return c.html(layout({ title: offer.title, user, head: mapHead, body: offerDetail(offer, isOwner, user !== null) }));
});
