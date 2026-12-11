// Database access for access control and moderation: instance settings,
// invites, reports, accounts and news.

import { randomBytes } from 'node:crypto';
import { sql } from '../db.ts';
import { storedText, withDefault } from './texts.ts';

// ---------- Settings ----------

export const REGISTRATION_MODES = {
  offen: 'Offen: alle können sich registrieren',
  antrag: 'Auf Antrag: die Moderation gibt neue Konten frei',
  einladung: 'Nur mit Einladung: Registrierung nur mit Einladungslink',
  geschlossen: 'Geschlossen: keine neuen Konten',
} as const;
export type RegistrationMode = keyof typeof REGISTRATION_MODES;

export type Settings = {
  registration_mode: RegistrationMode;
  about_text: string; // introduction on /ueber
  house_rules: string;
  imprint: string;
  blocked_terms: string;
  custom_css: string; // custom CSS, served as /instanz.css
  blocked_domains: string; // federation: domains we do not talk to, one per line
  federation_mode: 'blocklist' | 'allowlist'; // allowlist: only allowed_domains
  allowed_domains: string;
  is_private: boolean; // pages only for signed-in users, no federation
};

export async function getSettings(): Promise<Settings> {
  const [row] = await sql<Settings[]>`
    SELECT registration_mode, about_text, house_rules, imprint, blocked_terms, custom_css, blocked_domains, federation_mode, allowed_domains, is_private FROM instance_settings WHERE id = 1
  `;
  return { ...row!, about_text: withDefault('about_text', row!.about_text), house_rules: withDefault('house_rules', row!.house_rules) };
}

// The settings are saved in three groups, as on the admin page

// "Allgemein": texts on the about page and the list of forbidden words
export async function updateGeneral(settings: Pick<Settings, 'about_text' | 'imprint' | 'blocked_terms'>): Promise<void> {
  await sql`
    UPDATE instance_settings SET
      about_text = ${storedText('about_text', settings.about_text)},
      imprint = ${settings.imprint},
      blocked_terms = ${settings.blocked_terms}
    WHERE id = 1
  `;
}

// "Aussehen": custom CSS (the logo has its own functions below)
export async function updateCustomCss(css: string): Promise<void> {
  await sql`UPDATE instance_settings SET custom_css = ${css} WHERE id = 1`;
}

// "Gefahrenzone": who may join, who may look, which rules apply
export async function updateDangerZone(settings: Pick<Settings, 'registration_mode' | 'is_private' | 'house_rules'>): Promise<void> {
  await sql`
    UPDATE instance_settings SET
      registration_mode = ${settings.registration_mode},
      is_private = ${settings.is_private},
      house_rules = ${storedText('house_rules', settings.house_rules)}
    WHERE id = 1
  `;
}

// Logo of the instance: file name in UPLOAD_DIR, or null
export async function getLogoPath(): Promise<string | null> {
  const [row] = await sql<{ logo_path: string | null }[]>`SELECT logo_path FROM instance_settings WHERE id = 1`;
  return row?.logo_path ?? null;
}

export async function setLogoPath(path: string | null): Promise<void> {
  await sql`UPDATE instance_settings SET logo_path = ${path} WHERE id = 1`;
}

// Federation rule: which other servers this instance talks to
export async function setDomainRules(rules: Pick<Settings, 'federation_mode' | 'blocked_domains' | 'allowed_domains'>): Promise<void> {
  await sql`
    UPDATE instance_settings SET federation_mode = ${rules.federation_mode},
      blocked_domains = ${rules.blocked_domains}, allowed_domains = ${rules.allowed_domains}
    WHERE id = 1
  `;
}

// Blocked terms: does one of them occur in the title or description?
// Returns the first term found, otherwise null. Case-insensitive.
export function findBlockedTerm(blockedTerms: string, text: string): string | null {
  const lowerText = text.toLowerCase();
  for (const line of blockedTerms.split('\n')) {
    const term = line.trim().toLowerCase();
    if (term && lowerText.includes(term)) return line.trim();
  }
  return null;
}

// ---------- Invites ----------

export async function createInvite(adminId: number): Promise<string> {
  const code = randomBytes(9).toString('base64url'); // 12 characters, hard to guess
  await sql`INSERT INTO invites (code, created_by) VALUES (${code}, ${adminId})`;
  return code;
}

export async function listOpenInvites() {
  return sql<{ code: string; created_at: Date }[]>`
    SELECT code, created_at FROM invites WHERE used_by IS NULL ORDER BY created_at DESC
  `;
}

export async function isInviteOpen(code: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM invites WHERE code = ${code} AND used_by IS NULL`;
  return rows.length > 0;
}

export async function useInvite(code: string, userId: number): Promise<void> {
  await sql`UPDATE invites SET used_by = ${userId}, used_at = now() WHERE code = ${code} AND used_by IS NULL`;
}

export async function deleteInvite(code: string): Promise<void> {
  await sql`DELETE FROM invites WHERE code = ${code} AND used_by IS NULL`;
}

// ---------- Reports ----------

// Abuse protection: how many reports did an account send in the last 24 hours,
// and does it already have an open report about the same offer/account?
export async function reportLimits(reporterId: number, offerId: number | null, userId: number | null) {
  const [row] = await sql<{ last_day: number; open_same: number }[]>`
    SELECT
      count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS last_day,
      count(*) FILTER (WHERE resolved_at IS NULL
        AND offer_id IS NOT DISTINCT FROM ${offerId} AND user_id IS NOT DISTINCT FROM ${userId})::int AS open_same
    FROM reports WHERE reporter_id = ${reporterId}
  `;
  return row!;
}

export async function createReport(report: {
  reporterId: number;
  offerId: number | null;
  userId: number | null;
  reason: string;
}): Promise<void> {
  await sql`
    INSERT INTO reports (reporter_id, offer_id, user_id, reason)
    VALUES (${report.reporterId}, ${report.offerId}, ${report.userId}, ${report.reason})
  `;
}

export type OpenReport = {
  id: number;
  reason: string;
  created_at: Date;
  reporter_name: string | null;
  offer_id: number | null;
  offer_title: string | null;
  offer_hidden: boolean | null;
  // the affected account: the reported account or the provider of the reported offer
  account_id: number;
  account_username: string;
  account_name: string;
  account_status: string;
};

export async function listOpenReports(): Promise<OpenReport[]> {
  return sql<OpenReport[]>`
    SELECT r.id, r.reason, r.created_at,
           reporter.display_name AS reporter_name,
           o.id AS offer_id, o.title AS offer_title, o.hidden AS offer_hidden,
           account.id AS account_id, account.username AS account_username,
           account.display_name AS account_name, account.status AS account_status
    FROM reports r
    LEFT JOIN users reporter ON reporter.id = r.reporter_id
    LEFT JOIN offers o ON o.id = r.offer_id
    JOIN users account ON account.id = COALESCE(r.user_id, o.user_id)
    WHERE r.resolved_at IS NULL
    ORDER BY r.created_at
  `;
}

export async function resolveReport(reportId: number): Promise<void> {
  await sql`UPDATE reports SET resolved_at = now() WHERE id = ${reportId}`;
}

export async function setOfferHidden(offerId: number, hidden: boolean): Promise<void> {
  await sql`UPDATE offers SET hidden = ${hidden} WHERE id = ${offerId}`;
}

// ---------- Accounts ----------

export type Account = {
  id: number;
  username: string;
  display_name: string;
  email: string;
  status: 'active' | 'pending' | 'blocked';
  is_admin: boolean;
  is_moderator: boolean;
  account_type: 'privat' | 'gewerblich';
  application_text: string;
  created_at: Date;
};

// Open applications first, blocked accounts last (nothing to do there)
export async function listAccounts(): Promise<Account[]> {
  return sql<Account[]>`
    SELECT id, username, display_name, email, status, is_admin, is_moderator, account_type, application_text, created_at
    FROM users ORDER BY status = 'pending' DESC, status = 'blocked', created_at DESC
  `;
}

// Approve, block or unblock an account. Admins cannot be blocked
// (or the last admin could lock themselves out).
export async function setAccountStatus(userId: number, status: 'active' | 'blocked'): Promise<void> {
  await sql`UPDATE users SET status = ${status} WHERE id = ${userId} AND NOT is_admin`;
  if (status === 'blocked') await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
}

// Reject an application: the account is deleted
export async function rejectApplication(userId: number): Promise<void> {
  await sql`DELETE FROM users WHERE id = ${userId} AND status = 'pending'`;
}

// ---------- News ----------

export type News = { id: number; title: string; body: string; created_at: Date; author_name: string | null };

export async function listNews(): Promise<News[]> {
  return sql<News[]>`
    SELECT news.id, news.title, news.body, news.created_at, users.display_name AS author_name
    FROM news LEFT JOIN users ON users.id = news.author_id
    ORDER BY news.created_at DESC, news.id DESC
  `;
}

export async function getNews(newsId: number): Promise<News | undefined> {
  const rows = await sql<News[]>`
    SELECT news.id, news.title, news.body, news.created_at, users.display_name AS author_name
    FROM news LEFT JOIN users ON users.id = news.author_id
    WHERE news.id = ${newsId}
  `;
  return rows[0];
}

// Returns the id of the new post
export async function createNews(authorId: number, title: string, body: string): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO news (author_id, title, body) VALUES (${authorId}, ${title}, ${body}) RETURNING id
  `;
  return row!.id;
}

export async function updateNews(newsId: number, title: string, body: string): Promise<void> {
  await sql`UPDATE news SET title = ${title}, body = ${body} WHERE id = ${newsId}`;
}

export async function deleteNews(newsId: number): Promise<void> {
  await sql`DELETE FROM news WHERE id = ${newsId}`;
}
