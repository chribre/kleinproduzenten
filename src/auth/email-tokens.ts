// One-time links sent by mail: confirm the address, set a new password.
//
// The link contains a long random token. The database only stores its
// SHA-256 hash, so someone reading the database cannot use the links.
// A token works once and only until it expires.

import { createHash, randomBytes } from 'node:crypto';
import { sql } from '../db.ts';

export type Purpose = 'confirm' | 'reset';

// How long a link is valid
const HOURS: Record<Purpose, number> = { confirm: 48, reset: 1 };

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Creates a new token. Older ones of the same purpose stop working.
export async function createToken(userId: number, purpose: Purpose): Promise<string> {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + HOURS[purpose] * 60 * 60 * 1000);
  await sql`DELETE FROM email_tokens WHERE user_id = ${userId} AND purpose = ${purpose}`;
  await sql`
    INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at)
    VALUES (${hashToken(token)}, ${userId}, ${purpose}, ${expiresAt})
  `;
  return token;
}

// Is the token valid? Returns the account, without using up the token.
export async function checkToken(token: string, purpose: Purpose): Promise<number | null> {
  const [row] = await sql<{ user_id: number }[]>`
    SELECT user_id FROM email_tokens
    WHERE token_hash = ${hashToken(token)} AND purpose = ${purpose} AND expires_at > now()
  `;
  return row?.user_id ?? null;
}

// Uses up the token and returns the account (null if invalid or expired).
export async function useToken(token: string, purpose: Purpose): Promise<number | null> {
  const [row] = await sql<{ user_id: number }[]>`
    DELETE FROM email_tokens
    WHERE token_hash = ${hashToken(token)} AND purpose = ${purpose} AND expires_at > now()
    RETURNING user_id
  `;
  return row?.user_id ?? null;
}
