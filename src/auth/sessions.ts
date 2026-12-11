// Login sessions.
//
// How it works:
// 1. After a successful login we create a long random token.
// 2. The token is stored in the sessions table and sent to the browser as a cookie.
// 3. On every request loadUser() reads the cookie and looks up the token.
// 4. Logging out deletes the row.
//
// With two-factor login the password alone gives a session that "needs a
// code": it lasts 10 minutes and does not count as signed in. After the
// correct code it is replaced by a normal session (see auth/routes.ts).

import { randomBytes } from 'node:crypto';
import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { sql } from '../db.ts';
import { config } from '../config.ts';
import { countUnread } from '../messages/repository.ts';

const COOKIE_NAME = 'session';
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;

export type CurrentUser = {
  id: number;
  username: string;
  display_name: string;
  is_admin: boolean;
  is_moderator: boolean; // moderator role (admins may do everything moderators may)
  account_type: 'privat' | 'gewerblich';
  avatar_path: string | null; // profile picture, shown in the header
  unread: number; // unread messages, shown in the header
};

// Tells Hono that c.get('user') returns a CurrentUser (or null).
declare module 'hono' {
  interface ContextVariableMap {
    user: CurrentUser | null;
  }
}

export async function startSession(c: Context, userId: number, needsCode = false): Promise<void> {
  const token = randomBytes(32).toString('hex');
  const minutes = needsCode ? CODE_MINUTES : SESSION_DAYS * 24 * 60;
  const expiresAt = new Date(Date.now() + minutes * 60 * 1000);

  await sql`
    INSERT INTO sessions (token, user_id, expires_at, needs_code)
    VALUES (${token}, ${userId}, ${expiresAt}, ${needsCode})
  `;

  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true, // not readable by JavaScript in the browser
    sameSite: 'Lax', // not sent with forms from other sites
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

// The session that waits for the two-factor code, if there is one.
// Counts a wrong code; after 5 wrong codes the session ends.
export async function codeSession(c: Context): Promise<{ userId: number; attempts: number } | null> {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) return null;
  const [row] = await sql<{ user_id: number; code_attempts: number }[]>`
    SELECT user_id, code_attempts FROM sessions
    WHERE token = ${token} AND needs_code AND expires_at > now()
  `;
  return row ? { userId: row.user_id, attempts: row.code_attempts } : null;
}

export async function countWrongCode(c: Context): Promise<void> {
  const token = getCookie(c, COOKIE_NAME) ?? '';
  await sql`UPDATE sessions SET code_attempts = code_attempts + 1 WHERE token = ${token} AND needs_code`;
}

// The correct code was entered: the waiting session becomes a normal one
// (with a new token)
export async function finishCodeLogin(c: Context, userId: number): Promise<void> {
  const token = getCookie(c, COOKIE_NAME) ?? '';
  await sql`DELETE FROM sessions WHERE token = ${token} AND needs_code`;
  await startSession(c, userId);
}

// Signs out everywhere, e.g. after a new password was set
export async function endAllSessions(userId: number): Promise<void> {
  await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
}

// Middleware: runs before every page and stores the signed-in user in c.get('user').
export async function loadUser(c: Context, next: Next): Promise<void> {
  const token = getCookie(c, COOKIE_NAME);
  let user: CurrentUser | null = null;

  if (token) {
    const rows = await sql<Omit<CurrentUser, 'unread'>[]>`
      SELECT users.id, users.username, users.display_name, users.is_admin, users.is_moderator, users.account_type, users.avatar_path
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token = ${token} AND sessions.expires_at > now()
        AND NOT sessions.needs_code -- still waiting for the two-factor code
        AND users.status = 'active' -- blocked accounts are signed out immediately
    `;
    if (rows[0]) {
      user = { ...rows[0], unread: await countUnread(rows[0].id) };
    }
  }

  c.set('user', user);
  await next();
}

// Middleware for pages that require a signed-in user.
export async function requireUser(c: Context, next: Next): Promise<Response | void> {
  if (!c.get('user')) {
    return c.redirect('/anmelden');
  }
  await next();
}

// Middleware for the moderation page: moderators and admins
export async function requireModerator(c: Context, next: Next): Promise<Response | void> {
  const user = c.get('user');
  if (!user) return c.redirect('/anmelden');
  if (!user.is_admin && !user.is_moderator) return c.text('Nur für die Moderation.', 403);
  await next();
}

// Middleware for instance settings: admins only
export async function requireAdmin(c: Context, next: Next): Promise<Response | void> {
  const user = c.get('user');
  if (!user) return c.redirect('/anmelden');
  if (!user.is_admin) return c.text('Nur für Admins.', 403);
  await next();
}
