// Offer pages and the map API.
//
// Each route connects a path (e.g. GET /angebote/neu) with a function that
// builds the response. GET = show a page, POST = submit a form.

import { listFilterGroups } from '../badges/repository.ts';
import { Hono } from 'hono';
import { requireUser, type CurrentUser } from '../auth/sessions.ts';
import { layout, notFound } from '../views/layout.ts';
import { mapHead, mapPage, offerForm, type OfferFormValues } from '../views/offers.ts';
import { findCategory } from './categories.ts';
import { DURATIONS, parseOfferForm } from './validation.ts';
import { deleteImage, filesFrom, saveImage, uploadUrl } from '../uploads.ts';
import { getOwnProfile } from '../users/profile.ts';
import { findBlockedTerm, getSettings } from '../admin/repository.ts';
import { formatPrice, formatQuantity, categoryLabel, categoryColor, formatRemaining, formatRemainingUntil, imageUrl, offerUrl } from './format.ts';
import { groupNews, isMember, listMyGroups, type GroupNews } from '../groups/repository.ts';
import {
  confirmPermanentOffer,
  createOffer,
  deleteOffer,
  setOfferImage,
  extendOffer,
  findActiveOffersOfUsername,
  findOffersOfUser,
  findOffersOnMap,
  findProvidersMatching,
  getExactLocation,
  getOffer,
  markTaken,
  updateOffer,
  type Offer,
  setOfferGroup,
  setOfferProduct,
} from './repository.ts';
import { getProduct, listProducts, matchProduct } from '../products/repository.ts';
import { offerIconUrl } from './product-icons.ts';
import { seasonText } from '../products/season.ts';
import { publishOffer, unpublishOffer } from '../federation/outbox.ts';
import { findRemoteOffersOnMap, type RemoteOffer } from '../federation/remote-offers.ts';

export const offerRoutes = new Hono();

// The offer form page (new or edit), optionally with errors (status 400)
async function formPage(
  user: CurrentUser,
  options: { action: string; values: OfferFormValues; errors: string[]; currentImage?: string | null },
) {
  const isEdit = options.action !== '/angebote/neu';
  return layout({
    title: isEdit ? 'Angebot bearbeiten' : 'Angebot einstellen',
    user,
    head: mapHead,
    body: offerForm({
      commercial: user.account_type === 'gewerblich',
      action: options.action,
      values: options.values,
      errors: options.errors,
      isEdit,
      currentImage: options.currentImage,
      groups: (await listMyGroups(user.id)).filter((g) => g.accepted),
      products: await listProducts(),
    }),
  });
}

// Home page with the map
offerRoutes.get('/', async (c) => {
  const user = c.get('user');
  const filterGroups = await listFilterGroups();
  const myGroups = user ? (await listMyGroups(user.id)).filter((g) => g.accepted) : [];
  return c.html(layout({ title: 'Karte', user, head: mapHead, body: mapPage(filterGroups, myGroups), fullscreen: true }));
});

// Map API: returns offers as GeoJSON (a standard format for points on maps
// that MapLibre understands directly).
//
// Three kinds of query:
//   /api/angebote?bbox=12.3,51.3,12.5,51.4&category=obst,gemuese&free=1   all in the map area
//   /api/angebote?q=apfel&category=obst&free=1                           search everywhere
//   /api/angebote?anbieter=gartenhof                                     all of one provider
//   /api/angebote?bbox=…&nur_gruppe=3,5                                  offers of these groups' members (members only)
//   optional &gruppe=Bio,Naturnaher%20Garten: only offers with a badge from these filter groups
offerRoutes.get('/api/angebote', async (c) => {
  const username = c.req.query('anbieter');
  let offers: Offer[];
  // Offers from connected instances (federation); not in the provider view
  let remote: RemoteOffer[] = [];
  const viewerId = c.get('user')?.id ?? null;
  // Categories present in the map area (for the round buttons), regardless of the category filter
  let presentCategories: string[] = [];

  // Providers whose name matches the search (only when searching)
  let providers: { username: string; display_name: string }[] = [];
  // Group view: only for members; the number of new offers per group comes along
  const groupIds = (c.req.query('nur_gruppe') ?? '').split(',').map(Number).filter((id) => id > 0).slice(0, 20);
  let news: GroupNews[] = [];
  if (groupIds.length > 0) {
    for (const id of groupIds) {
      if (viewerId === null || !(await isMember(id, viewerId))) return c.json({ error: 'keine Gruppe' }, 403);
    }
    news = await groupNews(groupIds);
  }
  const inGroups = groupIds.length > 0 ? groupIds : undefined;

  if (username) {
    offers = await findActiveOffersOfUsername(username, viewerId);
  } else {
    const search = (c.req.query('q') ?? '').trim().slice(0, 100);
    const bbox = (c.req.query('bbox') ?? '').split(',').map(Number);
    const hasBbox = bbox.length === 4 && bbox.every((n) => Number.isFinite(n));
    // With a search term we search everywhere, otherwise only in the map area
    if (!search && !hasBbox) {
      return c.json({ error: 'bbox, q oder anbieter fehlt' }, 400);
    }
    // Several categories are comma separated; unknown ones are ignored
    const categories = (c.req.query('category') ?? '').split(',').filter((key) => findCategory(key));
    const filter = {
      bbox: search ? undefined : (bbox as [number, number, number, number]),
      freeOnly: c.req.query('free') === '1',
      filterGroups: (c.req.query('gruppe') ?? '').split(',').map((g) => g.trim()).filter(Boolean).slice(0, 20),
      search: search || undefined,
      groupIds: inGroups,
    };
    offers = await findOffersOnMap({ ...filter, categories }, viewerId);
    // Offers from other instances do not belong to a group
    if (!inGroups) remote = await findRemoteOffersOnMap({ ...filter, categories }, viewerId);
    // With a category selected we query again without it, so the buttons of
    // the other categories stay visible.
    const all = categories.length > 0
      ? [...(await findOffersOnMap(filter, viewerId)), ...(inGroups ? [] : await findRemoteOffersOnMap(filter, viewerId))]
      : [...offers, ...remote];
    presentCategories = [...new Set(all.map((offer) => offer.category))];
    if (search) providers = await findProvidersMatching(search);
  }

  return c.json({
    type: 'FeatureCollection',
    categories: presentCategories,
    providers: providers.map((p) => ({ username: p.username, displayName: p.display_name })),
    // One green box per group in the list (at most two): new offers in the last 14 days
    groups: news.map((g) => ({ groupId: g.group_id, groupName: g.group_name, newOffers: g.new_offers })),
    features: [...offers.map((offer) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [offer.lon, offer.lat] },
      properties: {
        id: offer.id,
        title: offer.title,
        category: offer.category,
        categoryLabel: categoryLabel(offer.category),
        color: categoryColor(offer.category),
        image: imageUrl(offer),
        icon: offerIconUrl(offer.category, offer.product_name), // if the photo is missing
        price: formatPrice(offer),
        quantity: formatQuantity(offer),
        remaining: formatRemaining(offer),
        placeName: offer.place_name,
        pickupInfo: offer.pickup_info,
        // Short version for the side panel; the full text is on the offer page
        description: offer.description.length > 280 ? offer.description.slice(0, 277) + '…' : offer.description,
        exact: offer.location_is_exact_public,
        groupName: offer.group_name,
        // Season bar in the side panel (only products with a season)
        season: offer.product_name && offer.season_months && offer.season_months.length > 0
          ? { label: `Saison ${offer.product_name}: ${seasonText(offer.season_months)}`, months: offer.season_months }
          : null,
        username: offer.username,
        displayName: offer.display_name,
        providerOfferCount: offer.provider_offer_count,
        // Badges of the provider (verified if moderation confirmed them)
        badges: offer.provider_badges.map((badge) => ({
          name: badge.name,
          image: badge.image ? uploadUrl(badge.image) : null,
          verified: badge.verified,
        })),
      },
    })), ...remote.map(remoteFeature)],
  });
});

// A remote offer on the map: the photo comes from the other instance,
// details on the other instance (url), messages from here (remoteId)
function remoteFeature(offer: RemoteOffer) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [offer.lon, offer.lat] },
    properties: {
      id: `r${offer.id}`,
      remote: true,
      remoteId: offer.id,
      domain: offer.domain,
      url: offer.url,
      title: offer.title,
      category: offer.category,
      categoryLabel: categoryLabel(offer.category),
      color: categoryColor(offer.category),
      image: offer.image_url || offerIconUrl(offer.category),
      icon: offerIconUrl(offer.category),
      price: offer.price,
      quantity: '',
      remaining: formatRemainingUntil(offer.ends_at),
      placeName: offer.place_name,
      pickupInfo: '',
      description: offer.description.length > 280 ? offer.description.slice(0, 277) + '…' : offer.description,
      exact: false,
      username: '',
      displayName: offer.provider_name,
      handle: offer.provider_handle,
      badges: [],
    },
  };
}

// The offer form contains text and maybe a photo. This function separates
// both, validates the data and saves a new photo. If anything is wrong, an
// already saved photo is deleted again.
async function readOfferForm(
  c: { req: { parseBody: (options: { all: true }) => Promise<Record<string, unknown>> } },
  user: CurrentUser,
) {
  const raw = await c.req.parseBody({ all: true });
  const text: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (typeof value === 'string') text[name] = value;
  }

  const result = parseOfferForm(text);
  const errors = result.ok ? [] : [...result.errors];

  // Some categories (meat) are only for commercial accounts
  const category = findCategory(text['category'] ?? '');
  if (category?.commercialOnly && user.account_type !== 'gewerblich') {
    errors.push(`„${category.label}“ können nur gewerbliche Konten anbieten (Kontoart im Profil).`);
  }

  // Blocked terms: things the house rules do not allow
  const settings = await getSettings();
  const blocked = findBlockedTerm(settings.blocked_terms, `${text['title'] ?? ''} ${text['description'] ?? ''}`);
  if (blocked) {
    errors.push(`„${blocked}“ darf auf dieser Instanz nicht angeboten werden (siehe Hausregeln unter „Über“).`);
  }

  let newImage: string | null = null;
  const file = filesFrom(raw['image'])[0];
  if (file && errors.length === 0) {
    const upload = await saveImage(file);
    if (upload.ok) newImage = upload.path;
    else errors.push(upload.error);
  }

  // Only for one group? Only groups the person belongs to.
  const groupId = Number(text['sichtbarkeit']) || null;
  if (groupId !== null && !(await isMember(groupId, user.id))) errors.push('Diese Gruppe gibt es nicht (mehr).');

  // Product (for the season bar): chosen in the form (product-pick.js),
  // "0" = removed by the person, empty = guess from the title (without JavaScript)
  const chosen = text['product_id'] ?? '';
  const product = chosen === '0' ? undefined
    : chosen !== '' ? await getProduct(Number(chosen) || 0)
    : await matchProduct(text['title'] ?? '');
  const productId = product?.id ?? null;

  return { text, result, errors, newImage, removeImage: text['remove_image'] === 'on', groupId, productId };
}

// Form: new offer
offerRoutes.get('/angebote/neu', requireUser, async (c) => {
  const values: OfferFormValues = { price_type: 'vb', duration_days: '7', ask_before_expiry: 'on', unit: 'kg' };

  // Prefill the pickup location from the profile (can be changed on the map)
  const profile = await getOwnProfile(c.get('user')!.id);
  if (profile && profile.exact_lat !== null && profile.exact_lon !== null) {
    values.lat = String(profile.exact_lat);
    values.lon = String(profile.exact_lon);
    values.place_name = profile.place_name;
    values.exact_public = profile.location_is_exact_public ? 'on' : '';
  }

  return c.html(await formPage(c.get('user')!, { action: '/angebote/neu', values, errors: [] }));
});

offerRoutes.post('/angebote/neu', requireUser, async (c) => {
  const user = c.get('user')!;
  const { text, result, errors, newImage, groupId, productId } = await readOfferForm(c, user);

  if (!result.ok || errors.length > 0) {
    // Show the form again with the entered values and the errors
    return c.html(await formPage(user, { action: '/angebote/neu', values: text, errors }), 400);
  }

  const id = await createOffer(user.id, result.value);
  await setOfferGroup(id, user.id, groupId);
  await setOfferProduct(id, user.id, productId);
  if (newImage) await setOfferImage(id, user.id, newImage);
  await publishOffer(id, true);
  return c.redirect(offerUrl({ username: user.username, id }));
});

// Form: edit offer
offerRoutes.get('/angebote/:id{[0-9]+}/bearbeiten', requireUser, async (c) => {
  const user = c.get('user')!;
  const offer = await getOffer(Number(c.req.param('id')));
  const exact = offer && (await getExactLocation(offer.id, user.id));
  if (!offer || !exact) {
    return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  }

  // Stored values as form fields
  const values: OfferFormValues = {
    title: offer.title,
    description: offer.description,
    category: offer.category,
    quantity: offer.quantity ? String(Number(offer.quantity)).replace('.', ',') : '',
    unit: offer.unit ?? '',
    price_type: offer.price_type,
    price: offer.price_cents !== null ? (offer.price_cents / 100).toFixed(2).replace('.', ',') : '',
    price_per_unit: offer.price_per_unit ? 'on' : '',
    lat: String(exact.lat),
    lon: String(exact.lon),
    place_name: offer.place_name,
    exact_public: offer.location_is_exact_public ? 'on' : '',
    pickup_info: offer.pickup_info,
    ask_before_expiry: offer.ask_before_expiry ? 'on' : '',
    duration_days: offer.is_permanent ? 'dauer' : '7',
    season_start: offer.season_start ? String(offer.season_start) : '',
    season_end: offer.season_end ? String(offer.season_end) : '',
    sichtbarkeit: offer.group_id ? String(offer.group_id) : '',
    product_id: offer.product_id ? String(offer.product_id) : '0',
  };

  return c.html(await formPage(user, {
    action: `/angebote/${offer.id}/bearbeiten`,
    values,
    errors: [],
    currentImage: offer.image_path,
  }));
});

offerRoutes.post('/angebote/:id{[0-9]+}/bearbeiten', requireUser, async (c) => {
  const user = c.get('user')!;
  const offer = await getOffer(Number(c.req.param('id')));
  // Only own offers may be edited
  if (!offer || offer.user_id !== user.id) {
    return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  }

  const { text, result, errors, newImage, removeImage, groupId, productId } = await readOfferForm(c, user);

  if (!result.ok || errors.length > 0) {
    const action = `/angebote/${offer.id}/bearbeiten`;
    return c.html(await formPage(user, { action, values: text, errors, currentImage: offer.image_path }), 400);
  }

  // updateOffer only changes offers of this account (see WHERE in repository.ts)
  await updateOffer(offer.id, user.id, result.value);
  await setOfferGroup(offer.id, user.id, groupId);
  await setOfferProduct(offer.id, user.id, productId);

  // Photo: a new one replaces the old; "Foto entfernen" deletes it
  if (newImage || removeImage) {
    const old = await setOfferImage(offer.id, user.id, newImage);
    if (old) await deleteImage(old);
  }
  await publishOffer(offer.id, false);
  return c.redirect(offerUrl(offer));
});

// Extend, mark as taken, delete.
// The repository functions only change offers of the signed-in account
// (WHERE user_id = …); afterwards other servers learn about the change.
offerRoutes.post('/angebote/:id{[0-9]+}/verlaengern', requireUser, async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const days = Number(form['days']);
  const id = Number(c.req.param('id'));
  if (DURATIONS.includes(days)) {
    await extendOffer(id, c.get('user')!.id, days);
    await publishOwnOffer(id, c.get('user')!.id);
  }
  return c.redirect('/uebersicht');
});

// Confirm a permanent offer: "Ja, noch da" or "Wieder anbieten"
offerRoutes.post('/angebote/:id{[0-9]+}/noch-da', requireUser, async (c) => {
  const id = Number(c.req.param('id'));
  await confirmPermanentOffer(id, c.get('user')!.id);
  await publishOwnOffer(id, c.get('user')!.id);
  return c.redirect('/uebersicht');
});

offerRoutes.post('/angebote/:id{[0-9]+}/vergeben', requireUser, async (c) => {
  const id = Number(c.req.param('id'));
  await markTaken(id, c.get('user')!.id);
  await publishOwnOffer(id, c.get('user')!.id); // no longer visible: sends a Delete
  return c.redirect('/uebersicht');
});

offerRoutes.post('/angebote/:id{[0-9]+}/loeschen', requireUser, async (c) => {
  const offer = await getOffer(Number(c.req.param('id')));
  const user = c.get('user')!;
  if (offer && offer.user_id === user.id) {
    const image = await deleteOffer(offer.id, user.id);
    if (image) await deleteImage(image);
    await unpublishOffer(offer);
  }
  return c.redirect('/uebersicht');
});

// Federation: send the current state of an own offer to other servers
async function publishOwnOffer(offerId: number, userId: number): Promise<void> {
  const offer = await getOffer(offerId);
  if (offer && offer.user_id === userId) await publishOffer(offerId, false);
}
