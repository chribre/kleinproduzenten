// Anmeldesitzungen.
//
// Ablauf:
// 1. Nach erfolgreichem Login erzeugen wir ein langes Zufallstoken.
// 2. Das Token wird in der Tabelle sessions gespeichert und als Cookie an den Browser geschickt.
// 3. Bei jeder Anfrage liest loadUser() das Cookie, sucht das Token und weiß so, wer angemeldet ist.
// 4. Beim Abmelden wird die Zeile gelöscht.

import { randomBytes } from 'node:crypto';
import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { sql } from '../db.ts';
import { config } from '../config.ts';
import { countUnread } from '../messages/repository.ts';

const COOKIE_NAME = 'session';
const SESSION_DAYS = 30;

export type CurrentUser = {
  id: number;
  username: string;
  display_name: string;
  is_admin: boolean;
  is_moderator: boolean; // Moderationsrolle (Admins dürfen alles, was Moderierende dürfen)
  account_type: 'privat' | 'gewerblich';
  unread: number; // ungelesene Nachrichten, für die Kopfzeile
};

// Damit Hono weiß, dass c.get('user') einen CurrentUser (oder null) liefert.
declare module 'hono' {
  interface ContextVariableMap {
    user: CurrentUser | null;
  }
}

export async function startSession(c: Context, userId: number): Promise<void> {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await sql`INSERT INTO sessions (token, user_id, expires_at) VALUES (${token}, ${userId}, ${expiresAt})`;

  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true, // JavaScript im Browser kann das Cookie nicht lesen
    sameSite: 'Lax', // wird bei Formularen von fremden Seiten nicht mitgeschickt
    secure: config.publicUrl.startsWith('https://'),
    path: '/',
    expires: expiresAt,
  });
}

export async function endSession(c: Context): Promise<void> {
  const token = getCookie(c, COOKIE_NAME);
  if (token) {
    await sql`DELETE FROM sessions WHERE token = ${token}`;
  }
  deleteCookie(c, COOKIE_NAME, { path: '/' });
}

// Middleware: läuft vor jeder Seite und legt den angemeldeten Nutzer in c.get('user') ab.
export async function loadUser(c: Context, next: Next): Promise<void> {
  const token = getCookie(c, COOKIE_NAME);
  let user: CurrentUser | null = null;

  if (token) {
    const rows = await sql<Omit<CurrentUser, 'unread'>[]>`
      SELECT users.id, users.username, users.display_name, users.is_admin, users.is_moderator, users.account_type
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token = ${token} AND sessions.expires_at > now()
        AND users.status = 'active' -- gesperrte Konten sind sofort abgemeldet
    `;
    if (rows[0]) {
      user = { ...rows[0], unread: await countUnread(rows[0].id) };
    }
  }

  c.set('user', user);
  await next();
}

// Middleware für Seiten, die nur Angemeldete sehen dürfen.
export async function requireUser(c: Context, next: Next): Promise<Response | void> {
  if (!c.get('user')) {
    return c.redirect('/anmelden');
  }
  await next();
}

// Middleware für das Adminpanel: nur für Admins
// Für die Moderationsseite: Moderierende und Admins
export async function requireModerator(c: Context, next: Next): Promise<Response | void> {
  const user = c.get('user');
  if (!user) return c.redirect('/anmelden');
  if (!user.is_admin && !user.is_moderator) return c.text('Nur für die Moderation.', 403);
  await next();
}

export async function requireAdmin(c: Context, next: Next): Promise<Response | void> {
  const user = c.get('user');
  if (!user) return c.redirect('/anmelden');
  if (!user.is_admin) return c.text('Nur für Admins.', 403);
  await next();
}
