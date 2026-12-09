// Adminpanel: nur für Admins (das erste Konto einer Instanz ist automatisch Admin).
//
//   GET  /admin                                  alles auf einer Seite
//   POST /admin/einstellungen                    Registrierungsmodus, Hausregeln, Ausschlussliste, Impressum, eigenes CSS
//   POST /admin/einladungen                      neuen Einladungslink erzeugen
//   POST /admin/einladungen/:code/loeschen
//   POST /admin/konten/:id/freigeben|ablehnen|sperren|entsperren
//   POST /admin/meldungen/:id/angebot-ausblenden|konto-sperren|erledigt
//   GET  /admin/neuigkeiten/neu                  Formular für einen neuen Beitrag
//   POST /admin/neuigkeiten                      Beitrag veröffentlichen
//   GET  /admin/neuigkeiten/:id                  Beitrag bearbeiten
//   POST /admin/neuigkeiten/:id                  Änderungen speichern
//   POST /admin/neuigkeiten/:id/loeschen         Beitrag und seine hochgeladenen Bilder löschen
//   POST /admin/auszeichnungen                   neue Auszeichnung (z. B. „Öko-zertifiziert“)
//   POST /admin/auszeichnungen/:id/loeschen
//   POST /admin/bilder                           Bild für einen Beitrag hochladen (antwortet mit JSON)
//
//   POST /melden                                 Meldung an die Admins (für alle Angemeldeten)

import { createBadge, deleteBadge, listBadges } from '../badges/repository.ts';
import { Hono } from 'hono';
import { requireAdmin, requireUser } from '../auth/sessions.ts';
import { html } from 'hono/html';
import { getOffer } from '../offers/repository.ts';
import { getProfile } from '../users/profile.ts';
import { layout, notFound } from '../views/layout.ts';
import { newsForm } from '../views/news.ts';
import { uploadedImages } from '../news/markdown.ts';
import { deleteImage, filesFrom, saveImage, uploadUrl } from '../uploads.ts';
import { adminPage } from '../views/admin.ts';
import {
  REGISTRATION_MODES,
  createInvite,
  createReport,
  createNews,
  deleteInvite,
  deleteNews,
  getNews,
  getSettings,
  listAccounts,
  listNews,
  listOpenInvites,
  listOpenReports,
  rejectApplication,
  resolveReport,
  setAccountStatus,
  setOfferHidden,
  updateNews,
  updateSettings,
  type RegistrationMode,
} from './repository.ts';

export const adminRoutes = new Hono();

// Alle Admin-Adressen verlangen ein Admin-Konto
adminRoutes.use('/admin', requireAdmin);
adminRoutes.use('/admin/*', requireAdmin);

adminRoutes.get('/admin', async (c) => {
  const body = adminPage({
    settings: await getSettings(),
    saved: c.req.query('gespeichert') !== undefined,
    reports: await listOpenReports(),
    accounts: await listAccounts(),
    invites: await listOpenInvites(),
    news: await listNews(),
    badges: await listBadges(),
  });
  return c.html(layout({ title: 'Adminpanel', user: c.get('user'), body }));
});

// Formulartext holen, Leerraum am Rand entfernen und auf eine Höchstlänge kürzen
async function readForm(c: { req: { parseBody: () => Promise<unknown> } }) {
  const form = (await c.req.parseBody()) as Record<string, string>;
  return (name: string, max: number) => (form[name] ?? '').trim().slice(0, max);
}

adminRoutes.post('/admin/einstellungen', async (c) => {
  const field = await readForm(c);
  const mode = field('registration_mode', 20);
  await updateSettings({
    registration_mode: (mode in REGISTRATION_MODES ? mode : 'offen') as RegistrationMode,
    house_rules: field('house_rules', 10000),
    imprint: field('imprint', 5000),
    blocked_terms: field('blocked_terms', 5000),
    custom_css: field('custom_css', 20000),
  });
  return c.redirect('/admin?gespeichert#einstellungen');
});

adminRoutes.post('/admin/einladungen', async (c) => {
  await createInvite(c.get('user')!.id);
  return c.redirect('/admin#einladungen');
});

adminRoutes.post('/admin/einladungen/:code/loeschen', async (c) => {
  await deleteInvite(c.req.param('code'));
  return c.redirect('/admin#einladungen');
});

adminRoutes.post('/admin/konten/:id{[0-9]+}/:action{freigeben|ablehnen|sperren|entsperren}', async (c) => {
  const userId = Number(c.req.param('id'));
  const action = c.req.param('action');
  if (action === 'ablehnen') await rejectApplication(userId);
  else await setAccountStatus(userId, action === 'sperren' ? 'blocked' : 'active');
  return c.redirect(action === 'freigeben' || action === 'ablehnen' ? '/admin#antraege' : '/admin#konten');
});

adminRoutes.post('/admin/meldungen/:id{[0-9]+}/:action{angebot-ausblenden|konto-sperren|erledigt}', async (c) => {
  const reportId = Number(c.req.param('id'));
  const report = (await listOpenReports()).find((r) => r.id === reportId);
  if (report) {
    if (c.req.param('action') === 'angebot-ausblenden' && report.offer_id) await setOfferHidden(report.offer_id, true);
    if (c.req.param('action') === 'konto-sperren') await setAccountStatus(report.account_id, 'blocked');
    await resolveReport(reportId);
  }
  return c.redirect('/admin#meldungen');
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
  if (title) await updateNews(id, title, field('body', 20000));
  return c.redirect(`/neuigkeiten/${id}`);
});

adminRoutes.post('/admin/neuigkeiten/:id{[0-9]+}/loeschen', async (c) => {
  const news = await getNews(Number(c.req.param('id')));
  if (news) {
    await deleteNews(news.id);
    for (const image of uploadedImages(news.body)) await deleteImage(image);
  }
  return c.redirect('/admin#neuigkeiten');
});

// Neue Auszeichnung, optional mit Bild (z. B. Logo eines Gütesiegels; JPEG, PNG oder WebP)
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
  await createBadge(name, description, imagePath, filterGroup);
  return c.redirect('/admin#auszeichnungen');
});

adminRoutes.post('/admin/auszeichnungen/:id{[0-9]+}/loeschen', async (c) => {
  const image = await deleteBadge(Number(c.req.param('id')));
  if (image) await deleteImage(image);
  return c.redirect('/admin#auszeichnungen');
});

// Bild hochladen. Das Skript public/news-editor.js fügt die Adresse dann in den Text ein.
adminRoutes.post('/admin/bilder', async (c) => {
  const file = filesFrom((await c.req.parseBody())['image'])[0];
  if (!file) return c.json({ error: 'Kein Bild ausgewählt.' }, 400);
  const upload = await saveImage(file);
  if (!upload.ok) return c.json({ error: upload.error }, 400);
  return c.json({ url: uploadUrl(upload.path) });
});

// Meldung von Angemeldeten: entweder zu einem Angebot (offer_id) oder zu einem Konto (username)
adminRoutes.post('/melden', requireUser, async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const reason = String(form['reason'] ?? '').trim().slice(0, 2000);
  const offer = form['offer_id'] ? await getOffer(Number(form['offer_id'])) : undefined;
  const profile = form['username'] ? await getProfile(String(form['username'])) : undefined;

  if (!reason || (!offer && !profile)) {
    return c.text('Meldung unvollständig.', 400);
  }
  await createReport({ reporterId: user.id, offerId: offer?.id ?? null, userId: offer ? null : profile!.id, reason });

  const back = offer ? `/${offer.username}/${offer.id}` : `/${profile!.username}`;
  const body = html`
    <h1>Danke für deine Meldung</h1>
    <p>Die Admins dieser Instanz schauen sie sich an.</p>
    <p><a href="${back}">Zurück</a></p>`;
  return c.html(layout({ title: 'Meldung gesendet', user, body }));
});
