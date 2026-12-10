// Page "Anmeldung absichern": switch two-factor login on and off.
//
//   GET  /profil/sicherheit       status, or QR code to set it up
//   POST /profil/sicherheit/an    first code from the app: switch on
//   POST /profil/sicherheit/aus   password: switch off

import { Hono } from 'hono';
import { sql } from '../db.ts';
import { layout } from '../views/layout.ts';
import { recoveryCodes, twoFactorOn, twoFactorSetup } from '../views/security.ts';
import { requireUser, type CurrentUser } from './sessions.ts';
import { verifyPassword } from './passwords.ts';
import { disable, enable, newSecret, qrCode, status } from './two-factor.ts';

export const securityRoutes = new Hono();

const TITLE = 'Anmeldung absichern';

// The secret comes back from the form, so check its format
const SECRET = /^[A-Z2-7]{32}$/;

async function statusPage(user: CurrentUser, errors: string[] = []) {
  const { enabled, recoveryCodesLeft } = await status(user.id);
  if (enabled) return layout({ title: TITLE, user, body: twoFactorOn(recoveryCodesLeft, errors) });
  const secret = newSecret();
  return layout({ title: TITLE, user, body: twoFactorSetup(secret, qrCode(secret, user.username), errors) });
}

securityRoutes.get('/profil/sicherheit', requireUser, async (c) => c.html(await statusPage(c.get('user')!)));

securityRoutes.post('/profil/sicherheit/an', requireUser, async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const secret = String(form['secret'] ?? '');
  const code = String(form['code'] ?? '').replace(/\s/g, '');
  if (!SECRET.test(secret)) return c.redirect('/profil/sicherheit');

  const codes = await enable(user.id, secret, code);
  if (!codes) {
    // Same QR code again, so the app entry stays valid
    const body = twoFactorSetup(secret, qrCode(secret, user.username), ['Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.']);
    return c.html(layout({ title: TITLE, user, body }), 400);
  }
  return c.html(layout({ title: 'Notfallcodes', user, body: recoveryCodes(codes) }));
});

securityRoutes.post('/profil/sicherheit/aus', requireUser, async (c) => {
  const user = c.get('user')!;
  const form = await c.req.parseBody();
  const [row] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${user.id}`;
  if (!(await verifyPassword(String(form['password'] ?? ''), row!.password_hash))) {
    return c.html(await statusPage(user, ['Das Passwort ist falsch.']), 400);
  }
  await disable(user.id);
  return c.redirect('/profil/sicherheit');
});
