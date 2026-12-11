// Instance settings (/admin): admins only (the first account of an instance becomes admin).
//
//   GET  /admin                                  everything on one page
//   POST /admin/einstellungen                    "Allgemein": about text, imprint, blocked terms
//   POST /admin/aussehen                         custom CSS
//   POST /admin/gefahrenzone                     registration mode, private instance, house rules;
//                                                only with the instance name typed as confirmation
//   POST /admin/einladungen                      create an invite link
//   POST /admin/einladungen/:code/loeschen
//   POST /admin/moderation                       grant the moderator role (reports, applications, accounts: see /moderation)
//   POST /admin/moderation/:id/entziehen
//   GET  /admin/neuigkeiten/neu                  form for a new post
//   POST /admin/neuigkeiten                      publish a post
//   GET  /admin/neuigkeiten/:id                  edit a post
//   POST /admin/neuigkeiten/:id                  save changes
//   POST /admin/neuigkeiten/:id/loeschen         delete a post and its uploaded images
//   POST /admin/auszeichnungen                   new badge (e.g. "Öko-zertifiziert")
//   POST /admin/auszeichnungen/:id                  edit a badge
//   POST /admin/auszeichnungen/:id/loeschen
//   POST /admin/logo                             upload the instance logo (all sizes, see uploads.ts)
//   POST /admin/logo/loeschen                    remove the logo
//   POST /admin/bilder                           upload an image for a post (answers with JSON)
//   POST /admin/instanzen                        connect with another instance (federation)
//   POST /admin/instanzen/:id/trennen            disconnect
//   POST /admin/domains                          which servers this instance talks to (block- or allowlist)
//
//   POST /melden                                 report to moderation (any signed-in user, max. 5 per day)

import { cleanUrl, createBadge, deleteBadge, listBadges, updateBadge } from '../badges/repository.ts';
import { canSeeOffer } from '../groups/repository.ts';
import { Hono } from 'hono';
import { requireAdmin, requireUser } from '../auth/sessions.ts';
import { html } from 'hono/html';
import { getOffer } from '../offers/repository.ts';
import { getProfile } from '../users/profile.ts';
import { layout, notFound } from '../views/layout.ts';
import { newsForm } from '../views/news.ts';
import { uploadedImages } from '../news/markdown.ts';
import { deleteImage, deleteLogo, filesFrom, LOGO_SIZES, saveImage, saveLogo, uploadUrl } from '../uploads.ts';
import { adminPage } from '../views/admin.ts';
import { productEditPage, productListPage } from '../views/products.ts';
import { createProduct, deleteProduct, getProduct, listProducts, parseProductForm, updateProduct } from '../products/repository.ts';
import { findCategory } from '../offers/categories.ts';
import { findAccountId, setModerator } from '../moderation/repository.ts';
import { connectInstance, disconnectInstance, listConnections, listInstanceFollowers } from '../federation/connections.ts';
import { publishNews, unpublishNews } from '../federation/outbox.ts';
import { config } from '../config.ts';
import {
  REGISTRATION_MODES,
  createInvite,
  createReport,
  reportLimits,
  createNews,
  deleteInvite,
  deleteNews,
  getNews,
  getLogoPath,
  getSettings,
  setLogoPath,
  listAccounts,
  listNews,
  listOpenInvites,
  updateNews,
  updateCustomCss,
  updateDangerZone,
  updateGeneral,
  type Settings,
  setDomainRules,
  type RegistrationMode,
} from './repository.ts';

export const adminRoutes = new Hono();

// Maximum reports per account in 24 hours (moderators and admins exempt)
const REPORTS_PER_DAY = 5;

// Every admin path requires an admin account
adminRoutes.use('/admin', requireAdmin);
adminRoutes.use('/admin/*', requireAdmin);

// The whole admin page. dangerZone: a rejected change, shown again with its error.
async function page(c: { req: { query: (name: string) => string | undefined } }, dangerZone?: { values: Partial<Settings>; error: string }) {
  return adminPage({
    settings: { ...(await getSettings()), ...dangerZone?.values },
    dangerError: dangerZone?.error ?? '',
    logo: await getLogoPath(),
    saved: c.req.query('gespeichert') ?? '',
    invites: await listOpenInvites(),
    news: await listNews(),
    badges: await listBadges(),
    accounts: await listAccounts(),
    connections: await listConnections(),
    instanceFollowers: await listInstanceFollowers(),
    connectError: c.req.query('fehler') ?? '',
  });
}

adminRoutes.get('/admin', async (c) => {
  return c.html(layout({ title: 'Instanz-Einstellungen', user: c.get('user'), body: await page(c) }));
});

// Form text: trimmed and cut to a maximum length
async function readForm(c: { req: { parseBody: () => Promise<unknown> } }) {
  const form = (await c.req.parseBody()) as Record<string, string>;
  return (name: string, max: number) => (form[name] ?? '').trim().slice(0, max);
}

adminRoutes.post('/admin/einstellungen', async (c) => {
  const field = await readForm(c);
  await updateGeneral({
    about_text: field('about_text', 5000),
    imprint: field('imprint', 5000),
    blocked_terms: field('blocked_terms', 5000),
  });
  return c.redirect('/admin?gespeichert=allgemein#allgemein');
});

adminRoutes.post('/admin/aussehen', async (c) => {
  const field = await readForm(c);
  await updateCustomCss(field('custom_css', 20000));
  return c.redirect('/admin?gespeichert=aussehen#aussehen');
});

// Changes here affect the whole instance at once, so the admin has to type
// the instance name. Checked here on the server, not only in the browser.
adminRoutes.post('/admin/gefahrenzone', async (c) => {
  const field = await readForm(c);
  const mode = field('registration_mode', 20);
  const values = {
    registration_mode: (mode in REGISTRATION_MODES ? mode : 'offen') as RegistrationMode,
    is_private: field('is_private', 5) === 'on',
    house_rules: field('house_rules', 10000),
  };
  if (field('confirm', 200) !== config.instanceName) {
    const error = `Nicht gespeichert: Bitte zur Bestätigung genau „${config.instanceName}“ eintippen.`;
    const body = await page(c, { values, error });
    return c.html(layout({ title: 'Instanz-Einstellungen', user: c.get('user'), body }), 400);
  }
  await updateDangerZone(values);
  return c.redirect('/admin?gespeichert=gefahrenzone#gefahrenzone');
});

// The sizes come already rendered from the browser (public/logo-upload.js)
adminRoutes.post('/admin/logo', async (c) => {
  const form = await c.req.parseBody();
  const files = Object.fromEntries(LOGO_SIZES.map((size) => [size, filesFrom(form[size])[0]]));
  const saved = await saveLogo(files as Parameters<typeof saveLogo>[0]);
  if (!saved.ok) return c.json({ error: saved.error }, 400);
  const old = await getLogoPath();
  await setLogoPath(saved.path);
  if (old) await deleteLogo(old);
  return c.json({ ok: true });
});

adminRoutes.post('/admin/logo/loeschen', async (c) => {
  const old = await getLogoPath();
  await setLogoPath(null);
  if (old) await deleteLogo(old);
  return c.redirect('/admin#aussehen');
});

adminRoutes.post('/admin/einladungen', async (c) => {
  await createInvite(c.get('user')!.id);
  return c.redirect('/admin#gefahrenzone');
});

adminRoutes.post('/admin/einladungen/:code/loeschen', async (c) => {
  await deleteInvite(c.req.param('code'));
  return c.redirect('/admin#gefahrenzone');
});

// Grant the moderator role (picked in the form) or revoke it
adminRoutes.post('/admin/moderation', async (c) => {
  const field = await readForm(c);
  const userId = await findAccountId(field('account', 100));
  if (userId) await setModerator(userId, true);
  return c.redirect('/admin#rollen');
});

adminRoutes.post('/admin/moderation/:id{[0-9]+}/entziehen', async (c) => {
  await setModerator(Number(c.req.param('id')), false);
  return c.redirect('/admin#rollen');
});

adminRoutes.get('/admin/neuigkeiten/neu', (c) => {
  const body = newsForm({ action: '/admin/neuigkeiten', title: '', body: '' });
  return c.html(layout({ title: 'Neuer Beitrag', user: c.get('user'), body }));
});

adminRoutes.post('/admin/neuigkeiten', async (c) => {
  const field = await readForm(c);
  const title = field('title', 200);
  if (!title) return c.redirect('/admin/neuigkeiten/neu');
  const id = await createNews(c.get('user')!.id, title, field('body', 20000));
  await publishNews(id, true);
  return c.redirect(`/neuigkeiten/${id}`);
});

adminRoutes.get('/admin/neuigkeiten/:id{[0-9]+}', async (c) => {
  const news = await getNews(Number(c.req.param('id')));
  if (!news) return c.html(layout({ title: 'Nicht gefunden', user: c.get('user'), body: notFound() }), 404);
  const body = newsForm({ action: `/admin/neuigkeiten/${news.id}`, title: news.title, body: news.body, id: news.id });
  return c.html(layout({ title: 'Beitrag bearbeiten', user: c.get('user'), body }));
});

adminRoutes.post('/admin/neuigkeiten/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const field = await readForm(c);
  const title = field('title', 200);
  if (title) {
    await updateNews(id, title, field('body', 20000));
    await publishNews(id, false);
  }
  return c.redirect(`/neuigkeiten/${id}`);
});

adminRoutes.post('/admin/neuigkeiten/:id{[0-9]+}/loeschen', async (c) => {
  const news = await getNews(Number(c.req.param('id')));
  if (news) {
    await deleteNews(news.id);
    await unpublishNews(news.id);
    for (const image of uploadedImages(news.body)) await deleteImage(image);
  }
  return c.redirect('/admin#neuigkeiten');
});

// Connect with another instance: its offers appear on our map once it accepts
adminRoutes.post('/admin/instanzen', async (c) => {
  const field = await readForm(c);
  const error = await connectInstance(field('domain', 200));
  return c.redirect(error ? `/admin?fehler=${encodeURIComponent(error)}#instanzen` : '/admin#instanzen');
});

adminRoutes.post('/admin/domains', async (c) => {
  const field = await readForm(c);
  await setDomainRules({
    federation_mode: field('federation_mode', 20) === 'allowlist' ? 'allowlist' : 'blocklist',
    blocked_domains: field('blocked_domains', 5000),
    allowed_domains: field('allowed_domains', 5000),
  });
  return c.redirect('/admin#instanzen');
});

adminRoutes.post('/admin/instanzen/:id{[0-9]+}/trennen', async (c) => {
  await disconnectInstance(Number(c.req.param('id')));
  return c.redirect('/admin#instanzen');
});

// New badge, optionally with an image (e.g. a seal logo; JPEG, PNG or WebP)
adminRoutes.post('/admin/auszeichnungen', async (c) => {
  const form = await c.req.parseBody();
  const name = String(form['name'] ?? '').trim().slice(0, 40);
  const description = String(form['description'] ?? '').trim().slice(0, 200);
  const filterGroup = String(form['filter_group'] ?? '').trim().slice(0, 40);
  if (name.length < 2) return c.redirect('/admin#auszeichnungen');

  let imagePath: string | null = null;
  const file = filesFrom(form['image'])[0];
  if (file) {
    const upload = await saveImage(file);
    if (!upload.ok) return c.text(upload.error, 400);
    imagePath = upload.path;
  }
  await createBadge(name, description, imagePath, filterGroup, cleanUrl(String(form['url'] ?? '')), form['needs_check'] === 'on');
  return c.redirect('/admin#auszeichnungen');
});

// Edit a badge. A new image replaces the old one; "remove_image" removes it.
adminRoutes.post('/admin/auszeichnungen/:id{[0-9]+}', async (c) => {
  const form = await c.req.parseBody();
  const name = String(form['name'] ?? '').trim().slice(0, 40);
  if (name.length < 2) return c.redirect('/admin#auszeichnungen');

  let imagePath: string | null = null;
  const file = filesFrom(form['image'])[0];
  if (file) {
    const upload = await saveImage(file);
    if (!upload.ok) return c.text(upload.error, 400);
    imagePath = upload.path;
  }
  try {
    const oldImage = await updateBadge(Number(c.req.param('id')), {
      name,
      description: String(form['description'] ?? '').trim().slice(0, 200),
      filterGroup: String(form['filter_group'] ?? '').trim().slice(0, 40),
      url: cleanUrl(String(form['url'] ?? '')),
      needsCheck: form['needs_check'] === 'on',
      imagePath,
      keepImage: !file && form['remove_image'] !== 'on',
    });
    if (oldImage) await deleteImage(oldImage);
  } catch {
    // Name already taken by another badge (UNIQUE): keep everything as it was
    if (imagePath) await deleteImage(imagePath);
    return c.text('Eine Auszeichnung mit diesem Namen gibt es schon.', 400);
  }
  return c.redirect('/admin#auszeichnungen');
});

adminRoutes.post('/admin/auszeichnungen/:id{[0-9]+}/loeschen', async (c) => {
  const image = await deleteBadge(Number(c.req.param('id')));
  if (image) await deleteImage(image);
  return c.redirect('/admin#auszeichnungen');
});

// Image upload. public/news-editor.js then inserts the URL into the text.
// Product list (suggestions and season bar in the offer form)
const emptyProduct = { name: '', synonyms: '', category: '', months: [] };
const isCategory = (key: string) => findCategory(key) !== undefined;

adminRoutes.get('/admin/produkte', async (c) => {
  const body = productListPage(await listProducts(), { values: emptyProduct, errors: [] });
  return c.html(layout({ title: 'Produkte', user: c.get('user'), body }));
});

adminRoutes.post('/admin/produkte', async (c) => {
  const { errors, value } = parseProductForm(await c.req.parseBody({ all: true }) as Record<string, string | string[]>, isCategory);
  const duplicate = errors.length === 0 ? await createProduct(value) : null;
  if (errors.length > 0 || duplicate) {
    const body = productListPage(await listProducts(), { values: value, errors: duplicate ? [duplicate] : errors });
    return c.html(layout({ title: 'Produkte', user: c.get('user'), body }), 400);
  }
  return c.redirect('/admin/produkte');
});

adminRoutes.get('/admin/produkte/:id{[0-9]+}', async (c) => {
  const product = await getProduct(Number(c.req.param('id')));
  if (!product) return c.html(layout({ title: 'Nicht gefunden', user: c.get('user'), body: notFound() }), 404);
  return c.html(layout({ title: product.name, user: c.get('user'), body: productEditPage(product, product, []) }));
});

adminRoutes.post('/admin/produkte/:id{[0-9]+}', async (c) => {
  const product = await getProduct(Number(c.req.param('id')));
  if (!product) return c.html(layout({ title: 'Nicht gefunden', user: c.get('user'), body: notFound() }), 404);
  const { errors, value } = parseProductForm(await c.req.parseBody({ all: true }) as Record<string, string | string[]>, isCategory);
  const duplicate = errors.length === 0 ? await updateProduct(product.id, value) : null;
  if (errors.length > 0 || duplicate) {
    const body = productEditPage(product, value, duplicate ? [duplicate] : errors);
    return c.html(layout({ title: product.name, user: c.get('user'), body }), 400);
  }
  return c.redirect('/admin/produkte');
});

adminRoutes.post('/admin/produkte/:id{[0-9]+}/loeschen', async (c) => {
  await deleteProduct(Number(c.req.param('id')));
  return c.redirect('/admin/produkte');
});

adminRoutes.post('/admin/bilder', async (c) => {
  const file = filesFrom((await c.req.parseBody())['image'])[0];
  if (!file) return c.json({ error: 'Kein Bild ausgewählt.' }, 400);
  const upload = await saveImage(file);
  if (!upload.ok) return c.json({ error: upload.error }, 400);
  return c.json({ url: uploadUrl(upload.path) });
});

// Report by a signed-in user: about an offer (offer_id) or an account (username)
adminRoutes.post('/melden', requireUser, async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const reason = String(form['reason'] ?? '').trim().slice(0, 1000);
  const found = form['offer_id'] ? await getOffer(Number(form['offer_id'])) : undefined;
  const offer = found && (await canSeeOffer(found, user.id)) ? found : undefined;
  const profile = form['username'] ? await getProfile(String(form['username'])) : undefined;

  if (!reason || (!offer && !profile)) {
    return c.text('Meldung unvollständig.', 400);
  }
  const target = { offerId: offer?.id ?? null, userId: offer ? null : profile!.id };
  const back = offer ? `/${offer.username}/${offer.id}` : `/${profile!.username}`;

  // Abuse protection (moderators and admins exempt): one open report per offer
  // or account, and at most REPORTS_PER_DAY reports in 24 hours
  if (!user.is_admin && !user.is_moderator) {
    const limits = await reportLimits(user.id, target.offerId, target.userId);
    const problem = limits.open_same > 0
      ? 'Du hast das schon gemeldet. Die Moderation schaut sich deine Meldung an.'
      : limits.last_day >= REPORTS_PER_DAY
        ? `Du hast in den letzten 24 Stunden schon ${REPORTS_PER_DAY} Meldungen geschickt. Bitte versuche es morgen wieder.`
        : null;
    if (problem) {
      const body = html`<h1>Meldung nicht gesendet</h1><p>${problem}</p><p><a href="${back}">Zurück</a></p>`;
      return c.html(layout({ title: 'Meldung nicht gesendet', user, body }), 429);
    }
  }
  await createReport({ reporterId: user.id, ...target, reason });

  const body = html`
    <h1>Danke für deine Meldung</h1>
    <p>Die Moderation dieser Instanz schaut sie sich an.</p>
    <p><a href="${back}">Zurück</a></p>`;
  return c.html(layout({ title: 'Meldung gesendet', user, body }));
});
