// Moderation page: for moderators and admins.
// Admins grant the role in the instance settings (/admin).
//
//   GET  /moderation                                 everything on one page
//   POST /moderation/konten/:id/freigeben|ablehnen|sperren|entsperren
//   POST /moderation/meldungen/:id/angebot-ausblenden|konto-sperren|erledigt
//   POST /moderation/pruefen/:userId/:badgeId/bestaetigen|zuruecknehmen   verify a profile badge (taking back: admins only)
//   POST /moderation/warnungen                       send a warning to an account
//   POST /warnungen/:id/verstanden                   (anyone) acknowledge your own warning

import { Hono } from 'hono';
import { publishOffer, unpublishAllOffers } from '../federation/outbox.ts';
import { requireModerator, requireUser } from '../auth/sessions.ts';
import { layout } from '../views/layout.ts';
import { moderationPage } from '../views/moderation.ts';
import {
  listAccounts,
  listOpenReports,
  rejectApplication,
  resolveReport,
  setAccountStatus,
  setOfferHidden,
} from '../admin/repository.ts';
import {
  WARNING_REASONS,
  createWarning,
  findAccountId,
  listBadgeClaims,
  listWarnings,
  markWarningRead,
  setBadgeVerified,
  type WarningReason,
} from './repository.ts';

export const moderationRoutes = new Hono();

// Blocks an account. Moderators cannot block other moderators (only admins
// can), and admins cannot be blocked at all. Returns false if not allowed.
async function block(userId: number, byAdmin: boolean): Promise<boolean> {
  const target = (await listAccounts()).find((a) => a.id === userId);
  if (!target || target.is_admin || (target.is_moderator && !byAdmin)) return false;
  await setAccountStatus(userId, 'blocked');
  // Federation: blocked accounts' offers disappear on other servers too
  await unpublishAllOffers(userId);
  return true;
}

moderationRoutes.use('/moderation', requireModerator);
moderationRoutes.use('/moderation/*', requireModerator);

moderationRoutes.get('/moderation', async (c) => {
  const user = c.get('user')!;
  const body = moderationPage({
    isAdmin: user.is_admin,
    reports: await listOpenReports(),
    accounts: await listAccounts(),
    claims: await listBadgeClaims(),
    warnings: await listWarnings(),
    sent: c.req.query('verschickt') !== undefined,
  });
  return c.html(layout({ title: 'Moderation', user, body }));
});

moderationRoutes.post('/moderation/konten/:id{[0-9]+}/:action{freigeben|ablehnen|sperren|entsperren}', async (c) => {
  const userId = Number(c.req.param('id'));
  const action = c.req.param('action');
  if (action === 'sperren') {
    if (!(await block(userId, c.get('user')!.is_admin))) return c.text('Nur Admins können Moderierende sperren. Admins kann niemand sperren.', 403);
  } else if (action === 'ablehnen') await rejectApplication(userId);
  else await setAccountStatus(userId, 'active');
  return c.redirect(action === 'freigeben' || action === 'ablehnen' ? '/moderation#antraege' : '/moderation#konten');
});

moderationRoutes.post('/moderation/meldungen/:id{[0-9]+}/:action{angebot-ausblenden|konto-sperren|erledigt}', async (c) => {
  const reportId = Number(c.req.param('id'));
  const report = (await listOpenReports()).find((r) => r.id === reportId);
  if (report) {
    if (c.req.param('action') === 'angebot-ausblenden' && report.offer_id) {
      await setOfferHidden(report.offer_id, true);
      await publishOffer(report.offer_id, false); // hidden: sends a Delete
    }
    if (c.req.param('action') === 'konto-sperren' && !(await block(report.account_id, c.get('user')!.is_admin))) {
      return c.text('Nur Admins können Moderierende sperren. Admins kann niemand sperren.', 403);
    }
    await resolveReport(reportId);
  }
  return c.redirect('/moderation#meldungen');
});

// Moderators may only verify; taking a verification back is up to admins
moderationRoutes.post('/moderation/pruefen/:userId{[0-9]+}/:badgeId{[0-9]+}/:action{bestaetigen|zuruecknehmen}', async (c) => {
  const verify = c.req.param('action') === 'bestaetigen';
  if (!verify && !c.get('user')!.is_admin) return c.text('Nur Admins können eine Prüfung zurücknehmen.', 403);
  await setBadgeVerified(Number(c.req.param('userId')), Number(c.req.param('badgeId')), verify);
  return c.redirect('/moderation#pruefen');
});

moderationRoutes.post('/moderation/warnungen', async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const userId = await findAccountId(String(form['account'] ?? ''));
  const reason = (String(form['reason'] ?? '') in WARNING_REASONS ? form['reason'] : 'sonstiges') as WarningReason;
  const message = String(form['message'] ?? '').trim().slice(0, 1000);
  // No account, or "sonstiges" without text: send nothing
  if (!userId || (reason === 'sonstiges' && !message)) {
    return c.redirect('/moderation#warnungen');
  }
  await createWarning(userId, c.get('user')!.id, reason, message);
  return c.redirect('/moderation?verschickt#warnungen');
});

// The warned person acknowledges the warning on their dashboard
moderationRoutes.post('/warnungen/:id{[0-9]+}/verstanden', requireUser, async (c) => {
  await markWarningRead(Number(c.req.param('id')), c.get('user')!.id);
  return c.redirect('/uebersicht');
});
