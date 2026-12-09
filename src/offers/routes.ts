// Seiten und Schnittstellen für Angebote.
//
// Jede Route verbindet eine Adresse (z. B. GET /angebote/neu) mit einer Funktion,
// die die Antwort baut. GET = Seite anzeigen, POST = Formular abschicken.

import { badgeIdsFrom, getOfferBadgeIds, listBadges, listFilterGroups, setOfferBadges } from '../badges/repository.ts';
import { Hono } from 'hono';
import { requireUser, type CurrentUser } from '../auth/sessions.ts';
import { layout, notFound } from '../views/layout.ts';
import { mapHead, mapPage, offerForm, type OfferFormValues } from '../views/offers.ts';
import { findCategory } from './categories.ts';
import { DURATIONS, parseOfferForm } from './validation.ts';
import { deleteImage, filesFrom, saveImage, uploadUrl } from '../uploads.ts';
import { getOwnProfile } from '../users/profile.ts';
import { findBlockedTerm, getSettings } from '../admin/repository.ts';
import { formatPrice, formatQuantity, categoryLabel, categoryColor, formatRemaining, imageUrl, offerUrl } from './format.ts';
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
} from './repository.ts';

export const offerRoutes = new Hono();

// Startseite mit Karte
offerRoutes.get('/', async (c) => {
  const groups = await listFilterGroups();
  return c.html(layout({ title: 'Karte', user: c.get('user'), head: mapHead, body: mapPage(groups), fullscreen: true }));
});

// Schnittstelle für die Karte: liefert Angebote als GeoJSON
// (ein Standardformat für Punkte auf Karten, das MapLibre direkt versteht).
//
// Drei Arten der Abfrage:
//   /api/angebote?bbox=12.3,51.3,12.5,51.4&category=obst,gemuese&free=1   alle im Ausschnitt
//   /api/angebote?q=apfel&category=obst&free=1                           Suche überall (ohne Ausschnitt)
//   zusätzlich &gruppe=Bio,Naturnaher%20Garten: nur Angebote mit Auszeichnung aus diesen Filtergruppen
//   /api/angebote?anbieter=gartenhof                                     alle eines Anbieters
offerRoutes.get('/api/angebote', async (c) => {
  const username = c.req.query('anbieter');
  let offers: Offer[];
  // Kategorien, die es im Kartenausschnitt gibt (für die runden Knöpfe), unabhängig von der Kategorie-Auswahl
  let presentCategories: string[] = [];

  // Anbieter, deren Name zur Suche passt (nur bei einer Suche)
  let providers: { username: string; display_name: string }[] = [];

  if (username) {
    offers = await findActiveOffersOfUsername(username);
  } else {
    const search = (c.req.query('q') ?? '').trim().slice(0, 100);
    const bbox = (c.req.query('bbox') ?? '').split(',').map(Number);
    const hasBbox = bbox.length === 4 && bbox.every((n) => Number.isFinite(n));
    // Mit Suchbegriff wird überall gesucht, sonst nur im Kartenausschnitt
    if (!search && !hasBbox) {
      return c.json({ error: 'bbox, q oder anbieter fehlt' }, 400);
    }
    // Mehrere Kategorien sind mit Komma getrennt; unbekannte werden ignoriert
    const categories = (c.req.query('category') ?? '').split(',').filter((key) => findCategory(key));
    const filter = {
      bbox: search ? undefined : (bbox as [number, number, number, number]),
      freeOnly: c.req.query('free') === '1',
      filterGroups: (c.req.query('gruppe') ?? '').split(',').map((g) => g.trim()).filter(Boolean).slice(0, 20),
      search: search || undefined,
    };
    offers = await findOffersOnMap({ ...filter, categories });
    // Ist eine Kategorie gewählt, fragen wir ein zweites Mal ohne diese Auswahl,
    // damit die Knöpfe der anderen Kategorien sichtbar bleiben.
    const all = categories.length > 0 ? await findOffersOnMap(filter) : offers;
    presentCategories = [...new Set(all.map((offer) => offer.category))];
    if (search) providers = await findProvidersMatching(search);
  }

  return c.json({
    type: 'FeatureCollection',
    categories: presentCategories,
    providers: providers.map((p) => ({ username: p.username, displayName: p.display_name })),
    features: offers.map((offer) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [offer.lon, offer.lat] },
      properties: {
        id: offer.id,
        title: offer.title,
        category: offer.category,
        categoryLabel: categoryLabel(offer.category),
        color: categoryColor(offer.category),
        image: imageUrl(offer),
        price: formatPrice(offer),
        quantity: formatQuantity(offer),
        remaining: formatRemaining(offer),
        placeName: offer.place_name,
        pickupInfo: offer.pickup_info,
        // Kurzfassung für die Seitenleiste; der volle Text steht auf der Angebotsseite
        description: offer.description.length > 280 ? offer.description.slice(0, 277) + '…' : offer.description,
        exact: offer.location_is_exact_public,
        username: offer.username,
        displayName: offer.display_name,
        // Auszeichnungen von Angebot und Anbieter zusammen, jede nur einmal
        // (geprüft, wenn die Moderation sie am Profil bestätigt hat)
        badges: [...offer.badges, ...offer.provider_badges]
          .filter((badge, i, all) => all.findIndex((b) => b.name === badge.name) === i)
          .map((badge) => ({
            name: badge.name,
            image: badge.image ? uploadUrl(badge.image) : null,
            verified: offer.provider_badges.some((b) => b.name === badge.name && b.verified),
          })),
      },
    })),
  });
});

// Das Angebotsformular enthält Text und (vielleicht) ein Foto.
// Diese Funktion trennt beides, prüft die Angaben und speichert ein neues Foto.
// Ist etwas falsch, wird ein schon gespeichertes Foto wieder gelöscht.
async function readOfferForm(
  c: { req: { parseBody: (options: { all: true }) => Promise<Record<string, unknown>> } },
  user: CurrentUser,
) {
  // all: true liefert mehrfach vorkommende Felder (Häkchen bei Auszeichnungen) als Liste
  const raw = await c.req.parseBody({ all: true });
  const text: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (typeof value === 'string') text[name] = value;
  }

  const result = parseOfferForm(text);
  const errors = result.ok ? [] : [...result.errors];

  // Manche Kategorien (Wurst und Fleisch) nur für gewerbliche Konten
  const category = findCategory(text['category'] ?? '');
  if (category?.commercialOnly && user.account_type !== 'gewerblich') {
    errors.push(`„${category.label}“ können nur gewerbliche Konten anbieten (Kontoart im Profil).`);
  }

  // Ausschlussliste: Begriffe, die laut Hausregeln nicht angeboten werden dürfen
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

  const badgeIds = badgeIdsFrom(raw['badge']);
  return { text, result, errors, newImage, removeImage: text['remove_image'] === 'on', badgeIds };
}

// Formular: neues Angebot
offerRoutes.get('/angebote/neu', requireUser, async (c) => {
  const values: OfferFormValues = { price_type: 'vb', duration_days: '7', ask_before_expiry: 'on', unit: 'kg' };

  // Abholort vorausfüllen: mit dem Standort aus dem Profil (lässt sich auf der Karte ändern)
  const profile = await getOwnProfile(c.get('user')!.id);
  if (profile && profile.exact_lat !== null && profile.exact_lon !== null) {
    values.lat = String(profile.exact_lat);
    values.lon = String(profile.exact_lon);
    values.place_name = profile.place_name;
    values.exact_public = profile.location_is_exact_public ? 'on' : '';
  }

  return c.html(
    layout({
      title: 'Angebot einstellen',
      user: c.get('user'),
      head: mapHead,
      body: offerForm({ commercial: c.get('user')!.account_type === 'gewerblich', action: '/angebote/neu', values, errors: [], isEdit: false, badges: { all: await listBadges(), selected: [] } }),
    }),
  );
});

offerRoutes.post('/angebote/neu', requireUser, async (c) => {
  const user = c.get('user')!;
  const { text, result, errors, newImage, badgeIds } = await readOfferForm(c, c.get('user')!);

  if (!result.ok || errors.length > 0) {
    // Formular mit den eingegebenen Werten und den Fehlern erneut zeigen
    return c.html(
      layout({
        title: 'Angebot einstellen',
        user,
        head: mapHead,
        body: offerForm({ commercial: c.get('user')!.account_type === 'gewerblich', action: '/angebote/neu', values: text, errors, isEdit: false, badges: { all: await listBadges(), selected: badgeIds } }),
      }),
      400,
    );
  }

  const id = await createOffer(user.id, result.value);
  await setOfferBadges(id, badgeIds);
  if (newImage) await setOfferImage(id, user.id, newImage);
  return c.redirect(offerUrl({ username: user.username, id }));
});

// Alte Adresse /angebote/11 leitet auf die neue Adresse /benutzername/11 weiter
offerRoutes.get('/angebote/:id{[0-9]+}', async (c) => {
  const offer = await getOffer(Number(c.req.param('id')));
  if (!offer) return c.html(layout({ title: 'Nicht gefunden', user: c.get('user'), body: notFound() }), 404);
  return c.redirect(offerUrl(offer), 301);
});

// Formular: Angebot bearbeiten
offerRoutes.get('/angebote/:id{[0-9]+}/bearbeiten', requireUser, async (c) => {
  const user = c.get('user')!;
  const offer = await getOffer(Number(c.req.param('id')));
  const exact = offer && (await getExactLocation(offer.id, user.id));
  if (!offer || !exact) {
    return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  }

  // Gespeicherte Werte in Formularfelder umwandeln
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
  };

  return c.html(
    layout({
      title: 'Angebot bearbeiten',
      user,
      head: mapHead,
      body: offerForm({ commercial: c.get('user')!.account_type === 'gewerblich',
        action: `/angebote/${offer.id}/bearbeiten`,
        values,
        errors: [],
        isEdit: true,
        currentImage: offer.image_path,
        badges: { all: await listBadges(), selected: await getOfferBadgeIds(offer.id) },
      }),
    }),
  );
});

offerRoutes.post('/angebote/:id{[0-9]+}/bearbeiten', requireUser, async (c) => {
  const user = c.get('user')!;
  const offer = await getOffer(Number(c.req.param('id')));
  // Nur eigene Angebote dürfen bearbeitet werden
  if (!offer || offer.user_id !== user.id) {
    return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  }

  const { text, result, errors, newImage, removeImage, badgeIds } = await readOfferForm(c, c.get('user')!);

  if (!result.ok || errors.length > 0) {
    return c.html(
      layout({
        title: 'Angebot bearbeiten',
        user,
        head: mapHead,
        body: offerForm({ commercial: c.get('user')!.account_type === 'gewerblich',
          action: `/angebote/${offer.id}/bearbeiten`,
          values: text,
          errors,
          isEdit: true,
          currentImage: offer.image_path,
          badges: { all: await listBadges(), selected: badgeIds },
        }),
      }),
      400,
    );
  }

  // updateOffer ändert nur Angebote, die diesem Konto gehören (siehe WHERE in repository.ts)
  await updateOffer(offer.id, user.id, result.value);
  await setOfferBadges(offer.id, badgeIds);

  // Foto: neues ersetzt das alte; "Foto entfernen" löscht es
  if (newImage || removeImage) {
    const old = await setOfferImage(offer.id, user.id, newImage);
    if (old) await deleteImage(old);
  }
  return c.redirect(offerUrl(offer));
});

// Frühere Adresse der eigenen Angebote: sie stehen jetzt in der Übersicht
offerRoutes.get('/meine-angebote', (c) => c.redirect('/uebersicht', 301));

// Verlängern, als vergeben markieren, löschen.
// Alle drei prüfen in der Datenbank, dass das Angebot dem angemeldeten Konto gehört.
offerRoutes.post('/angebote/:id{[0-9]+}/verlaengern', requireUser, async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const days = Number(form['days']);
  if (DURATIONS.includes(days)) {
    await extendOffer(Number(c.req.param('id')), c.get('user')!.id, days);
  }
  return c.redirect('/uebersicht');
});

// Dauerangebot bestätigen: „Ja, noch da“ oder „Wieder anbieten“
offerRoutes.post('/angebote/:id{[0-9]+}/noch-da', requireUser, async (c) => {
  await confirmPermanentOffer(Number(c.req.param('id')), c.get('user')!.id);
  return c.redirect('/uebersicht');
});

offerRoutes.post('/angebote/:id{[0-9]+}/vergeben', requireUser, async (c) => {
  await markTaken(Number(c.req.param('id')), c.get('user')!.id);
  return c.redirect('/uebersicht');
});

offerRoutes.post('/angebote/:id{[0-9]+}/loeschen', requireUser, async (c) => {
  const image = await deleteOffer(Number(c.req.param('id')), c.get('user')!.id);
  if (image) await deleteImage(image);
  return c.redirect('/uebersicht');
});
