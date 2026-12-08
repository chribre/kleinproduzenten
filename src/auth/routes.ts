// Registrieren, Anmelden, Abmelden.
//
// In Meilenstein 1 ist die Registrierung offen. Die Modi "auf Antrag",
// "nur mit Einladung" und "geschlossen" kommen in Meilenstein 2.

import { Hono } from 'hono';
import { html } from 'hono/html';
import { sql } from '../db.ts';
import { errorList, layout } from '../views/layout.ts';
import { hashPassword, verifyPassword } from './passwords.ts';
import { endSession, startSession } from './sessions.ts';
import { RESERVED_USERNAMES } from '../users/reserved.ts';

export const authRoutes = new Hono();

// ---------- Registrieren ----------

function registerForm(values: Record<string, string>, errors: string[]) {
  return html`
  <h1>Mitmachen</h1>
  ${errorList(errors)}
  <form method="post" action="/registrieren" class="narrow">
    <label>Name, der anderen angezeigt wird
      <input name="display_name" required maxlength="60" value="${values['display_name'] ?? ''}" placeholder="z. B. Gartenhof Müller">
    </label>
    <label>Benutzername (3–30 Zeichen: Kleinbuchstaben, Ziffern, _)
      <input name="username" required pattern="[a-z0-9_]{3,30}" value="${values['username'] ?? ''}">
    </label>
    <label>E-Mail-Adresse
      <input name="email" type="email" required value="${values['email'] ?? ''}">
    </label>
    <label>Passwort (mindestens 10 Zeichen)
      <input name="password" type="password" required minlength="10" autocomplete="new-password">
    </label>
    <button type="submit" class="button">Konto anlegen</button>
  </form>`;
}

authRoutes.get('/registrieren', (c) => {
  return c.html(layout({ title: 'Mitmachen', user: c.get('user'), body: registerForm({}, []) }));
});

authRoutes.post('/registrieren', async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const displayName = (form['display_name'] ?? '').trim();
  const username = (form['username'] ?? '').trim().toLowerCase();
  const email = (form['email'] ?? '').trim().toLowerCase();
  const password = form['password'] ?? '';

  const errors: string[] = [];
  if (displayName.length < 2 || displayName.length > 60) errors.push('Bitte einen Namen mit 2 bis 60 Zeichen angeben.');
  if (!/^[a-z0-9_]{3,30}$/.test(username)) errors.push('Der Benutzername darf nur Kleinbuchstaben, Ziffern und _ enthalten (3–30 Zeichen).');
  if (RESERVED_USERNAMES.has(username)) errors.push('Dieser Benutzername ist für die Seite reserviert. Bitte einen anderen wählen.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push('Bitte eine gültige E-Mail-Adresse angeben.');
  if (password.length < 10) errors.push('Das Passwort muss mindestens 10 Zeichen lang sein.');

  if (errors.length === 0) {
    const taken = await sql`SELECT 1 FROM users WHERE username = ${username} OR email = ${email}`;
    if (taken.length > 0) errors.push('Benutzername oder E-Mail-Adresse ist schon vergeben.');
  }

  if (errors.length > 0) {
    return c.html(layout({ title: 'Mitmachen', user: null, body: registerForm(form, errors) }), 400);
  }

  // Das erste Konto auf einer neuen Instanz wird automatisch Admin.
  const [{ count }] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM users`;
  const isAdmin = count === 0;

  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (username, display_name, email, password_hash, is_admin)
    VALUES (${username}, ${displayName}, ${email}, ${await hashPassword(password)}, ${isAdmin})
    RETURNING id
  `;

  await startSession(c, user!.id);
  return c.redirect('/');
});

// ---------- Anmelden ----------

function loginForm(email: string, errors: string[]) {
  return html`
  <h1>Anmelden</h1>
  ${errorList(errors)}
  <form method="post" action="/anmelden" class="narrow">
    <label>E-Mail-Adresse
      <input name="email" type="email" required value="${email}" autocomplete="username">
    </label>
    <label>Passwort
      <input name="password" type="password" required autocomplete="current-password">
    </label>
    <button type="submit" class="button">Anmelden</button>
  </form>
  <p>Noch kein Konto? <a href="/registrieren">Mitmachen</a></p>`;
}

authRoutes.get('/anmelden', (c) => {
  return c.html(layout({ title: 'Anmelden', user: c.get('user'), body: loginForm('', []) }));
});

authRoutes.post('/anmelden', async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const email = (form['email'] ?? '').trim().toLowerCase();
  const password = form['password'] ?? '';

  const [user] = await sql<{ id: number; password_hash: string }[]>`
    SELECT id, password_hash FROM users WHERE email = ${email}
  `;

  // Absichtlich dieselbe Meldung, egal ob die E-Mail oder das Passwort falsch ist.
  // So kann niemand herausfinden, welche E-Mail-Adressen hier ein Konto haben.
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return c.html(
      layout({ title: 'Anmelden', user: null, body: loginForm(email, ['E-Mail oder Passwort ist falsch.']) }),
      401,
    );
  }

  await startSession(c, user.id);
  return c.redirect('/');
});

// ---------- Abmelden ----------

authRoutes.post('/abmelden', async (c) => {
  await endSession(c);
  return c.redirect('/');
});
