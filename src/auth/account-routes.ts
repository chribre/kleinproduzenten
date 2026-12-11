// Page "Konto und Anmeldung": profile picture, login details, password, two-factor login.
//
//   GET  /konto                     everything on one page
//   POST /konto/profilbild          new profile picture, or remove it
//   POST /konto/passwort            change the password (needs the current one)
//   POST /konto/zwei-faktor/an      first code from the app: switch on
//   POST /konto/zwei-faktor/aus     password: switch off
//   GET  /profil/sicherheit         old address, leads to /konto

import { Hono } from 'hono';
import { sql } from '../db.ts';
import { layout } from '../views/layout.ts';
import { accountPage, recoveryCodes, twoFactorOn, twoFactorSetup } from '../views/account.ts';
import { endAllSessions, requireUser, startSession, type CurrentUser } from './sessions.ts';
import { hashPassword, verifyPassword } from './passwords.ts';
import { disable, enable, newSecret, qrCode, status } from './two-factor.ts';
import { getOwnProfile, setAvatar } from '../users/profile.ts';
import { deleteImage, filesFrom, saveImage } from '../uploads.ts';

export const accountRoutes = new Hono();
accountRoutes.use('/konto', requireUser);
accountRoutes.use('/konto/*', requireUser);

const TITLE = 'Konto und Anmeldung';
const MIN_PASSWORD = 10;

// Short confirmations after a redirect (?ok=...)
const NOTICES: Record<string, string> = {
  profilbild: 'Profilbild gespeichert.',
  passwort: 'Passwort geändert. Auf allen anderen Geräten bist du jetzt abgemeldet.',
  aus: 'Die Zwei-Faktor-Anmeldung ist ausgeschaltet.',
};

// The secret comes back from the form, so check its format
const SECRET = /^[A-Z2-7]{32}$/;

type Errors = { avatar?: string[]; password?: string[]; twoFactor?: string[] };

// The whole page. setupSecret: keep the same QR code after a wrong first code.
async function page(user: CurrentUser, notice = '', errors: Errors = {}, setupSecret = newSecret()) {
  const [row] = await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${user.id}`;
  const profile = (await getOwnProfile(user.id))!;
  const { enabled, recoveryCodesLeft } = await status(user.id);
  const twoFactor = enabled
    ? twoFactorOn(recoveryCodesLeft, errors.twoFactor ?? [])
    : twoFactorSetup(setupSecret, qrCode(setupSecret, user.username), errors.twoFactor ?? []);
  const body = accountPage({ user, email: row!.email, avatarPath: profile.avatar_path, notice, errors, twoFactor });
  return layout({ title: TITLE, user, body });
}

async function passwordIsRight(userId: number, password: string) {
  const [row] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${userId}`;
  return verifyPassword(password, row!.password_hash);
}

accountRoutes.get('/profil/sicherheit', (c) => c.redirect('/konto#zwei-faktor'));

accountRoutes.get('/konto', async (c) => c.html(await page(c.get('user')!, NOTICES[c.req.query('ok') ?? ''] ?? '')));

accountRoutes.post('/konto/profilbild', async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const file = filesFrom(form['avatar'])[0];
  let path: string | null = null;
  if (file) {
    const upload = await saveImage(file);
    if (!upload.ok) return c.html(await page(user, '', { avatar: [upload.error] }), 400);
    path = upload.path;
  } else if (form['remove_avatar'] !== 'on') {
    return c.redirect('/konto'); // nothing chosen
  }
  const old = await setAvatar(user.id, path);
  if (old) await deleteImage(old);
  return c.redirect('/konto?ok=profilbild');
});

accountRoutes.post('/konto/passwort', async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const newPassword = String(form['new_password'] ?? '');
  const errors: string[] = [];
  if (!(await passwordIsRight(user.id, String(form['password'] ?? '')))) errors.push('Das bisherige Passwort ist falsch.');
  if (newPassword.length < MIN_PASSWORD) errors.push(`Das neue Passwort muss mindestens ${MIN_PASSWORD} Zeichen lang sein.`);
  if (errors.length > 0) return c.html(await page(user, '', { password: errors }), 400);

  // Whoever knew the old password is signed out everywhere; this device gets a fresh session
  await sql`UPDATE users SET password_hash = ${await hashPassword(newPassword)} WHERE id = ${user.id}`;
  await endAllSessions(user.id);
  await startSession(c, user.id);
  return c.redirect('/konto?ok=passwort#passwort');
});

accountRoutes.post('/konto/zwei-faktor/an', async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const secret = String(form['secret'] ?? '');
  const code = String(form['code'] ?? '').replace(/\s/g, '');
  if (!SECRET.test(secret)) return c.redirect('/konto#zwei-faktor');

  const codes = await enable(user.id, secret, code);
  if (!codes) {
    const errors = { twoFactor: ['Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.'] };
    return c.html(await page(user, '', errors, secret), 400);
  }
  return c.html(layout({ title: 'Notfallcodes', user, body: recoveryCodes(codes) }));
});

accountRoutes.post('/konto/zwei-faktor/aus', async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  if (!(await passwordIsRight(user.id, String(form['password'] ?? '')))) {
    return c.html(await page(user, '', { twoFactor: ['Das Passwort ist falsch.'] }), 400);
  }
  await disable(user.id);
  return c.redirect('/konto?ok=aus#zwei-faktor');
});
