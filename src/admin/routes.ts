// Adminpanel: nur für Admins (das erste Konto einer Instanz ist automatisch Admin).
//
//   GET  /admin                                  alles auf einer Seite
//   POST /admin/einstellungen                    Registrierungsmodus, Hausregeln, Ausschlussliste, Impressum
//   POST /admin/einladungen                      neuen Einladungslink erzeugen
//   POST /admin/einladungen/:code/loeschen
//   POST /admin/konten/:id/freigeben|ablehnen|sperren|entsperren
//   POST /admin/meldungen/:id/angebot-ausblenden|konto-sperren|erledigt
//   POST /admin/neuigkeiten                      Beitrag veröffentlichen
//   POST /admin/neuigkeiten/:id/loeschen
//
//   POST /melden                                 Meldung an die Admins (für alle Angemeldeten)

import { Hono } from 'hono';
import { requireAdmin, requireUser } from '../auth/sessions.ts';
import { html } from 'hono/html';
import { getOffer } from '../offers/repository.ts';
import { getProfile } from '../users/profile.ts';
import { layout } from '../views/layout.ts';
import { adminPage } from '../views/admin.ts';
import {
  REGISTRATION_MODES,
  createInvite,
  createReport,
  createNews,
  deleteInvite,
  deleteNews,
  getSettings,
  listAccounts,
  listNews,
  listOpenInvites,
  listOpenReports,
  rejectApplication,
  resolveReport,
  setAccountStatus,
  setOfferHidden,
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

adminRoutes.post('/admin/neuigkeiten', async (c) => {
  const field = await readForm(c);
  const title = field('title', 200);
  if (title) await createNews(c.get('user')!.id, title, field('body', 10000));
  return c.redirect('/admin#neuigkeiten');
});

adminRoutes.post('/admin/neuigkeiten/:id{[0-9]+}/loeschen', async (c) => {
  await deleteNews(Number(c.req.param('id')));
  return c.redirect('/admin#neuigkeiten');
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
