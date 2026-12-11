// Pages reached from links in mails (only when mail is configured).
//
//   GET  /email-bestaetigen?token=…   confirm the address after registration
//   GET  /passwort-vergessen          ask for a link to set a new password
//   POST /passwort-vergessen
//   GET  /passwort-neu?token=…        form for the new password
//   POST /passwort-neu

import { Hono } from 'hono';
import { html } from 'hono/html';
import { sql } from '../db.ts';
import { config } from '../config.ts';
import { mail, trySend } from '../mail.ts';
import { errorList, layout } from '../views/layout.ts';
import { hashPassword } from './passwords.ts';
import { endAllSessions } from './sessions.ts';
import { checkToken, createToken, useToken } from './email-tokens.ts';
import { attemptLimit } from './attempts.ts';

export const emailRoutes = new Hono();

function page(title: string, body: ReturnType<typeof html>) {
  return layout({ title, user: null, body });
}

// ---------- Confirm the address ----------

// Sends the confirmation link. false = the mail could not be sent.
export async function sendConfirmation(userId: number, email: string): Promise<boolean> {
  const token = await createToken(userId, 'confirm');
  return trySend({
    to: email,
    subject: `E-Mail-Adresse bestätigen · ${config.instanceName}`,
    text: `Hallo,

bitte bestätige deine E-Mail-Adresse für ${config.instanceName} mit diesem Link:

${config.publicUrl}/email-bestaetigen?token=${token}

Der Link gilt 48 Stunden. Falls du dich nicht angemeldet hast, kannst du diese Mail ignorieren.
`,
  });
}

emailRoutes.get('/email-bestaetigen', async (c) => {
  const userId = await useToken(c.req.query('token') ?? '', 'confirm');
  if (userId === null) {
    return c.html(page('E-Mail bestätigen', html`<h1>Link ungültig</h1>
      <p>Der Link ist abgelaufen oder wurde schon benutzt. Melde dich einfach an: Ist die Adresse noch nicht bestätigt, schicken wir dir einen neuen Link.</p>
      <p><a class="button" href="/anmelden">Anmelden</a></p>`), 400);
  }
  await sql`UPDATE users SET email_confirmed = true WHERE id = ${userId}`;
  return c.html(page('E-Mail bestätigt', html`<h1>Danke!</h1>
    <p>Deine E-Mail-Adresse ist bestätigt.</p>
    <p><a class="button" href="/anmelden">Anmelden</a></p>`));
});

// ---------- Forgot password ----------

const noMail = html`<h1>Passwort vergessen</h1>
  <p>Auf dieser Instanz ist kein Mailversand eingerichtet. Bitte wende dich an die Instanzleitung.</p>`;

emailRoutes.get('/passwort-vergessen', (c) => {
  if (!mail.enabled) return c.html(page('Passwort vergessen', noMail));
  return c.html(page('Passwort vergessen', html`<h1>Passwort vergessen</h1>
    <p>Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.</p>
    <form method="post" action="/passwort-vergessen" class="narrow">
      <label>E-Mail-Adresse
        <input name="email" type="email" required autocomplete="username">
      </label>
      <button type="submit" class="button">Link schicken</button>
    </form>`));
});

const resetMails = attemptLimit(3, 60);

emailRoutes.post('/passwort-vergessen', async (c) => {
  if (!mail.enabled) return c.html(page('Passwort vergessen', noMail));
  const form = await c.req.parseBody();
  const email = String(form['email'] ?? '').trim().toLowerCase();

  const [user] = await sql<{ id: number }[]>`SELECT id FROM users WHERE email = ${email} AND status <> 'blocked'`;
  // At most 3 mails per address and hour, so nobody can flood a mailbox
  if (user && !resetMails.isBlocked(email)) {
    resetMails.count(email);
    const token = await createToken(user.id, 'reset');
    await trySend({
      to: email,
      subject: `Neues Passwort · ${config.instanceName}`,
      text: `Hallo,

mit diesem Link legst du ein neues Passwort für ${config.instanceName} fest:

${config.publicUrl}/passwort-neu?token=${token}

Der Link gilt eine Stunde. Falls du das nicht angefordert hast, kannst du diese Mail ignorieren. Dein Passwort bleibt dann unverändert.
`,
    });
  }

  // The same answer whether or not the address has an account, so nobody can
  // find out who is registered here
  return c.html(page('Passwort vergessen', html`<h1>Passwort vergessen</h1>
    <p>Falls es zu <strong>${email}</strong> ein Konto gibt, haben wir dir einen Link geschickt. Er gilt eine Stunde.</p>`));
});

// ---------- Set a new password ----------

function newPasswordForm(token: string, errors: string[]) {
  return page('Neues Passwort', html`<h1>Neues Passwort</h1>
    ${errorList(errors)}
    <form method="post" action="/passwort-neu" class="narrow">
      <input type="hidden" name="token" value="${token}">
      <label>Neues Passwort (mindestens 10 Zeichen)
        <input name="password" type="password" required minlength="10" autocomplete="new-password">
      </label>
      <button type="submit" class="button">Passwort speichern</button>
    </form>`);
}

const invalidLink = html`<h1>Link ungültig</h1>
  <p>Der Link ist abgelaufen oder wurde schon benutzt.</p>
  <p><a href="/passwort-vergessen">Neuen Link anfordern</a></p>`;

// Showing the form does not use up the link: some mail programs open links
// in advance to check them.
emailRoutes.get('/passwort-neu', async (c) => {
  const token = c.req.query('token') ?? '';
  if ((await checkToken(token, 'reset')) === null) return c.html(page('Neues Passwort', invalidLink), 400);
  return c.html(newPasswordForm(token, []));
});

emailRoutes.post('/passwort-neu', async (c) => {
  const form = await c.req.parseBody();
  const token = String(form['token'] ?? '');
  const password = String(form['password'] ?? '');
  if (password.length < 10) {
    return c.html(newPasswordForm(token, ['Das Passwort muss mindestens 10 Zeichen lang sein.']), 400);
  }

  const userId = await useToken(token, 'reset');
  if (userId === null) return c.html(page('Neues Passwort', invalidLink), 400);

  // The link came by mail, so the address is confirmed as well.
  // All sessions end: whoever knew the old password is signed out.
  await sql`UPDATE users SET password_hash = ${await hashPassword(password)}, email_confirmed = true WHERE id = ${userId}`;
  await endAllSessions(userId);

  return c.html(page('Neues Passwort', html`<h1>Passwort geändert</h1>
    <p>Du kannst dich jetzt mit dem neuen Passwort anmelden.</p>
    <p><a class="button" href="/anmelden">Anmelden</a></p>`));
});
