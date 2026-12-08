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
import { config } from '../config.ts';
import { mapHead } from '../views/offers.ts';
import { isValidPoint } from '../offers/location.ts';
import { updateProfile } from '../users/profile.ts';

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
    <fieldset>
      <legend>Standort</legend>
      <p class="hint">Bitte gib deinen Standort an, der für die meisten deiner Angebote gilt.
        Im Zweifelsfall reicht es, ungefähr auf deinen Ort zu tippen.
        Öffentlich gezeigt wird nur ein Umkreis von etwa 400 m.</p>
      <div id="pick-map" class="map small" data-style="${config.mapStyleUrl}"
        data-lat="${config.mapCenter.lat}" data-lon="${config.mapCenter.lon}" data-zoom="${config.mapCenter.zoom}"></div>
      <input type="hidden" name="lat" id="lat" value="${values['lat'] ?? ''}">
      <input type="hidden" name="lon" id="lon" value="${values['lon'] ?? ''}">
      <label>Ortsname
        <input name="place_name" required maxlength="100" value="${values['place_name'] ?? ''}" placeholder="z. B. Mirow">
      </label>
    </fieldset>
    <button type="submit" class="button">Konto anlegen</button>
  </form>
  <script src="/static/pick-location.js"></script>`;
}

authRoutes.get('/registrieren', (c) => {
  return c.html(layout({ title: 'Mitmachen', user: c.get('user'), head: mapHead, body: registerForm({}, []) }));
});

authRoutes.post('/registrieren', async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const displayName = (form['display_name'] ?? '').trim();
  const username = (form['username'] ?? '').trim().toLowerCase();
  const email = (form['email'] ?? '').trim().toLowerCase();
  const password = form['password'] ?? '';
  const placeName = (form['place_name'] ?? '').trim();
  const location = { lat: Number(form['lat']), lon: Number(form['lon']) };

  const errors: string[] = [];
  if (displayName.length < 2 || displayName.length > 60) errors.push('Bitte einen Namen mit 2 bis 60 Zeichen angeben.');
  if (!/^[a-z0-9_]{3,30}$/.test(username)) errors.push('Der Benutzername darf nur Kleinbuchstaben, Ziffern und _ enthalten (3–30 Zeichen).');
  if (RESERVED_USERNAMES.has(username)) errors.push('Dieser Benutzername ist für die Seite reserviert. Bitte einen anderen wählen.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push('Bitte eine gültige E-Mail-Adresse angeben.');
  if (password.length < 10) errors.push('Das Passwort muss mindestens 10 Zeichen lang sein.');
  // Die Seite arbeitet mit einer Karte, deshalb ist ein Standort Pflicht
  if (!form['lat'] || !form['lon'] || !isValidPoint(location)) errors.push('Bitte tippe auf der Karte auf deinen Standort.');
  if (placeName.length === 0 || placeName.length > 100) errors.push('Bitte einen Ortsnamen angeben (höchstens 100 Zeichen).');

  if (errors.length === 0) {
    const taken = await sql`SELECT 1 FROM users WHERE username = ${username} OR email = ${email}`;
    if (taken.length > 0) errors.push('Benutzername oder E-Mail-Adresse ist schon vergeben.');
  }

  if (errors.length > 0) {
    return c.html(layout({ title: 'Mitmachen', user: null, head: mapHead, body: registerForm(form, errors) }), 400);
  }

  // Das erste Konto auf einer neuen Instanz wird automatisch Admin.
  const [{ count }] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM users`;
  const isAdmin = count === 0;

  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (username, display_name, email, password_hash, is_admin)
    VALUES (${username}, ${displayName}, ${email}, ${await hashPassword(password)}, ${isAdmin})
    RETURNING id
  `;

  // Standort im Profil speichern (öffentlich nur vergröbert, siehe updateProfile)
  await updateProfile(user!.id, {
    displayName,
    bio: '',
    availability: '',
    placeName,
    location,
    locationIsExactPublic: false,
  });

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
