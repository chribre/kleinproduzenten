// Register, log in, log out.
//
// Admins choose how people can register (instance settings):
//   offen        anyone can create an account
//   antrag       new accounts must be approved by moderation
//   einladung    only with an invite link (/registrieren?einladung=CODE)
//   geschlossen  no new accounts
// The very first account of an instance is always allowed (and becomes admin).
//
// If mail is configured (src/mail.ts), new accounts confirm their address by
// a link before they can log in. Accounts with two-factor login enter a code
// from their app after the password.

import { asset } from '../views/asset.ts';
import { Hono } from 'hono';
import { html } from 'hono/html';
import { mapCredit } from '../views/map-credit.ts';
import { sql } from '../db.ts';
import { errorList, layout } from '../views/layout.ts';
import { hashPassword, verifyPassword } from './passwords.ts';
import { codeSession, countWrongCode, endSession, finishCodeLogin, startSession } from './sessions.ts';
import { checkCode } from './two-factor.ts';
import { attemptLimit } from './attempts.ts';
import { sendConfirmation } from './email-routes.ts';
import { mail } from '../mail.ts';
import { RESERVED_USERNAMES } from '../users/reserved.ts';
import { config } from '../config.ts';
import { mapHead } from '../views/offers.ts';
import { isValidPoint } from '../offers/location.ts';
import { updateProfile } from '../users/profile.ts';
import { getSettings, isInviteOpen, useInvite, type Settings } from '../admin/repository.ts';

export const authRoutes = new Hono();

// ---------- Register ----------

// Errors are keyed by field name and shown right below that field
type FieldErrors = Record<string, string>;

function fieldError(errors: FieldErrors, name: string) {
  return errors[name] ? html`<span class="field-error" role="alert">${errors[name]}</span>` : '';
}

function registerForm(values: Record<string, string>, errors: FieldErrors, settings: Settings) {
  const invalid = (name: string) => (errors[name] ? 'true' : 'false');
  return html`
  <h1>Mitmachen</h1>
  ${settings.registration_mode === 'antrag'
    ? html`<p class="hint">Neue Konten werden auf dieser Instanz erst von der Instanzleitung freigegeben.</p>`
    : ''}
  ${Object.keys(errors).length > 0 ? html`<p class="errors" role="alert">Bitte prüfe die rot markierten Angaben.</p>` : ''}
  <form method="post" action="/registrieren" class="narrow">
    <input type="hidden" name="einladung" value="${values['einladung'] ?? ''}">
    <label>Name, der anderen angezeigt wird
      <input name="display_name" required maxlength="60" value="${values['display_name'] ?? ''}" placeholder="z. B. Gartenhof Müller" aria-invalid="${invalid('display_name')}">
      ${fieldError(errors, 'display_name')}
    </label>
    <label>Föderale Adresse
      <span class="handle-field">@<input name="username" required pattern="[A-Za-z0-9_]{3,30}" value="${values['username'] ?? ''}" aria-invalid="${invalid('username')}"
        title="3 bis 30 Zeichen: Buchstaben a–z ohne Umlaute, Ziffern und _" autocapitalize="none" spellcheck="false">@${localHost}</span>
      ${fieldError(errors, 'username')}
      <span class="hint" id="handle-taken" hidden>Dieser Name war schon vergeben, deshalb hängt eine Zahl daran.</span>
      <span class="hint">Wird aus deinem Namen vorgeschlagen. Unter dieser Adresse findet man dich auch von anderen Instanzen aus
        (<a href="/ueber#foederation" target="_blank">was heißt das?</a>). Du kannst sie jetzt noch ändern, später nicht mehr.
        Erlaubt sind a–z ohne Umlaute, Ziffern und _ (3 bis 30 Zeichen).</span>
    </label>
    <label>E-Mail-Adresse
      <input name="email" type="email" required value="${values['email'] ?? ''}" aria-invalid="${invalid('email')}">
      ${fieldError(errors, 'email')}
    </label>
    <label>Passwort (mindestens 10 Zeichen)
      <input name="password" type="password" required minlength="10" autocomplete="new-password" aria-invalid="${invalid('password')}">
      ${fieldError(errors, 'password')}
    </label>
    <fieldset>
      <legend>Standort</legend>
      <p class="hint">Bitte gib deinen Standort an, der für die meisten deiner Angebote gilt.
        Tippe auf die Karte oder gib unten deinen Ort ein und wähle einen Vorschlag.
        Öffentlich gezeigt wird nur ein Umkreis von etwa 400 m.</p>
      <div id="pick-map" class="map small" data-style="${config.mapStyleUrl}" data-style-dark="${config.mapStyleDarkUrl}"
        data-lat="${config.mapCenter.lat}" data-lon="${config.mapCenter.lon}" data-zoom="${config.mapCenter.zoom}">${mapCredit()}</div>
      ${fieldError(errors, 'location')}
      <input type="hidden" name="lat" id="lat" value="${values['lat'] ?? ''}">
      <input type="hidden" name="lon" id="lon" value="${values['lon'] ?? ''}">
      <label>Ortsname
        <input name="place_name" required maxlength="100" value="${values['place_name'] ?? ''}" placeholder="z. B. Mirow" aria-invalid="${invalid('place_name')}">
        ${fieldError(errors, 'place_name')}
      </label>
    </fieldset>
    ${settings.registration_mode === 'antrag'
      ? html`<label>Kurz zu dir: Warum möchtest du mitmachen?
          <textarea name="application_text" rows="3" maxlength="1000" required aria-invalid="${invalid('application_text')}">${values['application_text'] ?? ''}</textarea>
          ${fieldError(errors, 'application_text')}
        </label>`
      : ''}
    ${settings.house_rules
      ? html`<fieldset>
          <legend>Hausregeln</legend>
          <div class="description rules">${settings.house_rules}</div>
          <label class="check"><input type="checkbox" name="accept_rules" required ${values['accept_rules'] === 'on' ? 'checked' : ''}> Ich habe die Hausregeln gelesen und halte mich daran.</label>
          ${fieldError(errors, 'accept_rules')}
        </fieldset>`
      : ''}
    <button type="submit" class="button">${settings.registration_mode === 'antrag' ? 'Antrag stellen' : 'Konto anlegen'}</button>
  </form>
  <script src="${asset('pick-location.js')}"></script>
  <script src="${asset('handle-suggest.js')}"></script>`;
}

// Host part of the federated address (@name@host)
const localHost = new URL(config.publicUrl).host;

// The wanted name, or with a number appended if it is taken or reserved
async function freeHandle(wanted: string): Promise<string> {
  const base = wanted.slice(0, 27); // room for the number
  const rows = await sql<{ username: string }[]>`SELECT username FROM users WHERE username LIKE ${base + '%'}`;
  const taken = new Set(rows.map((r) => r.username));
  const isFree = (name: string) => !taken.has(name) && !RESERVED_USERNAMES.has(name);
  if (isFree(wanted)) return wanted;
  let number = 2;
  while (!isFree(base + number)) number++;
  return base + number;
}

// Free address for the suggestion in the form (public/handle-suggest.js)
authRoutes.get('/registrieren/adresse', async (c) => {
  const wanted = c.req.query('name') ?? '';
  if (!/^[a-z0-9_]{3,30}$/.test(wanted)) return c.json({ handle: wanted });
  return c.json({ handle: await freeHandle(wanted) });
});

// Is registration possible right now? Returns the reason if not.
async function registrationClosedReason(settings: Settings, invite: string): Promise<string | null> {
  const [{ count }] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM users`;
  if (count === 0) return null; // the first account is always allowed
  if (settings.registration_mode === 'geschlossen') return 'Auf dieser Instanz können gerade keine neuen Konten angelegt werden.';
  if (settings.registration_mode === 'einladung' && !(await isInviteOpen(invite))) {
    return 'Auf dieser Instanz kann man nur mit einer Einladung mitmachen. Frag die Instanzleitung nach einem Einladungslink.';
  }
  return null;
}

function closedPage(reason: string) {
  return html`<h1>Mitmachen</h1><p>${reason}</p><p><a href="/ueber">Mehr über diese Instanz</a></p>`;
}

authRoutes.get('/registrieren', async (c) => {
  const settings = await getSettings();
  const invite = c.req.query('einladung') ?? '';
  const closed = await registrationClosedReason(settings, invite);
  const body = closed ? closedPage(closed) : registerForm({ einladung: invite }, {}, settings);
  return c.html(layout({ title: 'Mitmachen', user: c.get('user'), head: mapHead, body }));
});

authRoutes.post('/registrieren', async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const settings = await getSettings();
  const invite = form['einladung'] ?? '';
  const closed = await registrationClosedReason(settings, invite);
  if (closed) return c.html(layout({ title: 'Mitmachen', user: null, body: closedPage(closed) }), 403);

  const displayName = (form['display_name'] ?? '').trim();
  const username = (form['username'] ?? '').trim().toLowerCase();
  const email = (form['email'] ?? '').trim().toLowerCase();
  const password = form['password'] ?? '';
  const placeName = (form['place_name'] ?? '').trim();
  const location = { lat: Number(form['lat']), lon: Number(form['lon']) };

  const errors: FieldErrors = {};
  if (displayName.length < 2 || displayName.length > 60) errors['display_name'] = 'Bitte einen Namen mit 2 bis 60 Zeichen angeben.';
  if (!/^[a-z0-9_]{3,30}$/.test(username)) errors['username'] = 'Die Adresse darf nur a–z ohne Umlaute, Ziffern und _ enthalten (3 bis 30 Zeichen, keine Leerzeichen).';
  else if (RESERVED_USERNAMES.has(username)) errors['username'] = 'Diese Adresse ist für die Seite reserviert. Bitte eine andere wählen.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors['email'] = 'Bitte eine gültige E-Mail-Adresse angeben.';
  if (password.length < 10) errors['password'] = 'Das Passwort muss mindestens 10 Zeichen lang sein.';
  // The site is map based, so a location is required
  if (!form['lat'] || !form['lon'] || !isValidPoint(location)) errors['location'] = 'Bitte tippe auf der Karte auf deinen Standort.';
  if (placeName.length === 0 || placeName.length > 100) errors['place_name'] = 'Bitte einen Ortsnamen angeben (höchstens 100 Zeichen).';
  if (settings.house_rules && form['accept_rules'] !== 'on') errors['accept_rules'] = 'Bitte bestätige die Hausregeln.';
  const applicationText = (form['application_text'] ?? '').trim().slice(0, 1000);
  if (settings.registration_mode === 'antrag' && !applicationText) errors['application_text'] = 'Bitte schreib kurz, warum du mitmachen möchtest.';

  // Already taken? Checked together with the rest, so all problems show at once
  const [taken] = await sql<{ username: boolean; email: boolean }[]>`
    SELECT bool_or(username = ${username}) AS username, bool_or(email = ${email}) AS email
    FROM users WHERE username = ${username} OR email = ${email}`;
  if (taken?.username && !errors['username']) {
    form['username'] = await freeHandle(username); // offer a free one right away
    errors['username'] = `@${username} gibt es schon. Vorschlag: @${form['username']} (oder eine eigene Adresse).`;
  }
  if (taken?.email && !errors['email']) errors['email'] = 'Mit dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich damit an.';

  if (Object.keys(errors).length > 0) {
    return c.html(layout({ title: 'Mitmachen', user: null, head: mapHead, body: registerForm(form, errors, settings) }), 400);
  }

  // The first account of a new instance becomes admin.
  const [{ count }] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM users`;
  const isAdmin = count === 0;
  // In "antrag" mode the account waits for approval (except the first one)
  const status = settings.registration_mode === 'antrag' && !isAdmin ? 'pending' : 'active';
  // With mail configured the address must be confirmed (except for the first
  // account, so a broken mail setup cannot lock out the admin)
  const mustConfirm = mail.enabled && !isAdmin;

  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (username, display_name, email, password_hash, is_admin, status, application_text, email_confirmed)
    VALUES (${username}, ${displayName}, ${email}, ${await hashPassword(password)}, ${isAdmin}, ${status}, ${applicationText}, ${!mustConfirm})
    RETURNING id
  `;
  if (settings.registration_mode === 'einladung') await useInvite(invite, user!.id);

  // Store the location in the profile (shown publicly only coarsened, see updateProfile)
  await updateProfile(user!.id, {
    displayName,
    bio: '',
    availability: '',
    placeName,
    location,
    locationIsExactPublic: false,
  });

  if (mustConfirm) {
    const sent = await sendConfirmation(user!.id, email);
    const body = html`<h1>Fast geschafft</h1>
      ${sent
        ? html`<p>Wir haben dir eine E-Mail an <strong>${email}</strong> geschickt. Bitte klicke auf den Link darin, um deine Adresse zu bestätigen.</p>`
        : html`<p>Die Bestätigungsmail konnte gerade nicht verschickt werden. Versuch später, dich anzumelden: Dann schicken wir sie erneut.</p>`}
      ${status === 'pending' ? html`<p>Außerdem gibt die Instanzleitung deinen Antrag noch frei.</p>` : ''}`;
    return c.html(layout({ title: 'E-Mail bestätigen', user: null, body }));
  }

  if (status === 'pending') {
    const body = html`<h1>Danke!</h1>
      <p>Dein Antrag ist eingegangen. Sobald die Instanzleitung ihn freigegeben hat, kannst du dich anmelden.</p>`;
    return c.html(layout({ title: 'Antrag eingegangen', user: null, body }));
  }

  await startSession(c, user!.id);
  return c.redirect('/');
});

// ---------- Log in ----------

// At most 10 wrong passwords per address in 15 minutes
const wrongPasswords = attemptLimit(10, 15);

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
  ${mail.enabled ? html`<p><a href="/passwort-vergessen">Passwort vergessen?</a></p>` : ''}
  <p>Noch kein Konto? <a href="/registrieren">Mitmachen</a></p>`;
}

authRoutes.get('/anmelden', (c) => {
  return c.html(layout({ title: 'Anmelden', user: c.get('user'), body: loginForm('', []) }));
});

authRoutes.post('/anmelden', async (c) => {
  const form = (await c.req.parseBody()) as Record<string, string>;
  const email = (form['email'] ?? '').trim().toLowerCase();
  const password = form['password'] ?? '';

  // Against guessing passwords: after too many wrong ones, wait a while
  if (wrongPasswords.isBlocked(email)) {
    const message = 'Zu viele falsche Versuche mit dieser E-Mail-Adresse. Bitte warte 15 Minuten.';
    return c.html(layout({ title: 'Anmelden', user: null, body: loginForm(email, [message]) }), 429);
  }

  const [user] = await sql<{ id: number; password_hash: string; status: string; email_confirmed: boolean; has_code: boolean }[]>`
    SELECT id, password_hash, status, email_confirmed, totp_secret IS NOT NULL AS has_code
    FROM users WHERE email = ${email}
  `;

  // Same message whether the email or the password is wrong, so nobody can
  // find out which email addresses have an account here.
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    wrongPasswords.count(email);
    return c.html(
      layout({ title: 'Anmelden', user: null, body: loginForm(email, ['E-Mail oder Passwort ist falsch.']) }),
      401,
    );
  }

  wrongPasswords.reset(email);

  // Only after a correct password do we reveal that something is missing.
  // An unconfirmed address gets a fresh link (the old one may have expired).
  if (mail.enabled && !user.email_confirmed) {
    const sent = await sendConfirmation(user.id, email);
    const message = sent
      ? 'Bitte bestätige zuerst deine E-Mail-Adresse. Wir haben dir den Link gerade noch einmal geschickt.'
      : 'Bitte bestätige zuerst deine E-Mail-Adresse. Die Mail konnte gerade nicht verschickt werden, bitte versuch es später.';
    return c.html(layout({ title: 'Anmelden', user: null, body: loginForm(email, [message]) }), 403);
  }

  if (user.status !== 'active') {
    const message = user.status === 'pending'
      ? 'Dein Antrag wird noch geprüft. Du kannst dich anmelden, sobald er freigegeben ist.'
      : 'Dieses Konto ist gesperrt.';
    return c.html(layout({ title: 'Anmelden', user: null, body: loginForm(email, [message]) }), 403);
  }

  // Two-factor login: the password was right, now the code from the app
  if (user.has_code) {
    await startSession(c, user.id, true);
    return c.redirect('/anmelden/code');
  }

  await startSession(c, user.id);
  return c.redirect('/');
});

// ---------- Second step: code from the app ----------

const MAX_CODE_ATTEMPTS = 5;
// At most 10 wrong codes per account in 15 minutes
const wrongCodes = attemptLimit(10, 15);

function codeForm(errors: string[]) {
  return html`
  <h1>Anmelden</h1>
  ${errorList(errors)}
  <form method="post" action="/anmelden/code" class="narrow">
    <label>Code aus deiner Authenticator-App
      <input name="code" required autocomplete="one-time-code" inputmode="numeric" autofocus>
    </label>
    <p class="hint">Handy verloren? Dann gib einen deiner Notfallcodes ein.</p>
    <button type="submit" class="button">Bestätigen</button>
  </form>`;
}

authRoutes.get('/anmelden/code', async (c) => {
  if (!(await codeSession(c))) return c.redirect('/anmelden');
  return c.html(layout({ title: 'Anmelden', user: null, body: codeForm([]) }));
});

authRoutes.post('/anmelden/code', async (c) => {
  const session = await codeSession(c);
  if (!session) return c.redirect('/anmelden');

  // Wrong codes also count across logins, so codes cannot be guessed by logging in again and again
  const key = String(session.userId);
  if (wrongCodes.isBlocked(key)) {
    await endSession(c);
    const message = 'Zu viele falsche Codes. Bitte warte 15 Minuten und melde dich dann neu an.';
    return c.html(layout({ title: 'Anmelden', user: null, body: loginForm('', [message]) }), 429);
  }

  const form = await c.req.parseBody();
  if (await checkCode(session.userId, String(form['code'] ?? ''))) {
    wrongCodes.reset(key);
    await finishCodeLogin(c, session.userId);
    return c.redirect('/');
  }

  // Wrong code: after too many tries the password is needed again
  wrongCodes.count(key);
  if (session.attempts + 1 >= MAX_CODE_ATTEMPTS) {
    await endSession(c);
    const message = 'Zu viele falsche Codes. Bitte melde dich neu an.';
    return c.html(layout({ title: 'Anmelden', user: null, body: loginForm('', [message]) }), 401);
  }
  await countWrongCode(c);
  return c.html(layout({ title: 'Anmelden', user: null, body: codeForm(['Der Code stimmt nicht.']) }), 401);
});

// ---------- Log out ----------

authRoutes.post('/abmelden', async (c) => {
  await endSession(c);
  return c.redirect('/');
});
