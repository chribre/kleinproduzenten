// Two-factor login with an authenticator app (TOTP, RFC 6238).
//
// How it works:
// 1. When switching it on, the server creates a random secret and shows it
//    as a QR code. The app (e.g. Aegis, FreeOTP) stores it.
// 2. App and server both compute a 6-digit code from the secret and the
//    current time (it changes every 30 seconds). Nothing is sent anywhere.
// 3. At login, after the password, the code from the app must match.
//
// Recovery codes: 8 one-time codes for when the phone is lost.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { renderSVG } from 'uqr';
import { sql } from '../db.ts';
import { config } from '../config.ts';

const STEP_SECONDS = 30;
const RECOVERY_CODE_COUNT = 8;

// ---------- Base32 (how authenticator apps expect the secret) ----------

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Buffer): string {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}

export function base32Decode(text: string): Buffer {
  let bits = '';
  for (const char of text.toUpperCase().replace(/[\s=]/g, '')) {
    const value = ALPHABET.indexOf(char);
    if (value === -1) throw new Error('Invalid base32 character');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

// ---------- Codes ----------

// The 6-digit code for one 30-second time step (RFC 4226/6238)
export function totpCode(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', secret).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const number = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(number).padStart(6, '0');
}

// Which time step does the code belong to? Accepts the previous and the next
// step too, because phone clocks are often a few seconds off.
export function matchingStep(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 1000 / STEP_SECONDS);
  const key = base32Decode(secret);
  for (const step of [current - 1, current, current + 1]) {
    if (timingSafeEqual(Buffer.from(totpCode(key, step)), Buffer.from(code))) return step;
  }
  return null;
}

// ---------- Switching on ----------

export function newSecret(): string {
  return base32Encode(randomBytes(20));
}

// QR code (as SVG) with the address that authenticator apps understand
export function qrCode(secret: string, username: string): string {
  const issuer = config.instanceName;
  const host = new URL(config.publicUrl).host;
  const label = encodeURIComponent(`${issuer}:${username}@${host}`);
  const url = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
  return renderSVG(url, { pixelSize: 5 });
}

// Recovery codes look like "k7wq-3mzp": easy to type, hard to guess
function newRecoveryCode(): string {
  const text = base32Encode(randomBytes(5)).toLowerCase();
  return `${text.slice(0, 4)}-${text.slice(4)}`;
}

function hashRecoveryCode(code: string): string {
  const normalized = code.toLowerCase().replace(/[^a-z0-9]/g, '');
  return createHash('sha256').update(normalized).digest('hex');
}

// Switches two-factor login on, if the code from the app fits the secret.
// Returns the recovery codes to show once, or null if the code is wrong.
export async function enable(userId: number, secret: string, code: string): Promise<string[] | null> {
  const step = matchingStep(secret, code);
  if (step === null) return null;

  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
  await sql.begin(async (tx) => {
    await tx`UPDATE users SET totp_secret = ${secret}, totp_last_step = ${step} WHERE id = ${userId}`;
    await tx`DELETE FROM recovery_codes WHERE user_id = ${userId}`;
    for (const recoveryCode of codes) {
      await tx`INSERT INTO recovery_codes (user_id, code_hash) VALUES (${userId}, ${hashRecoveryCode(recoveryCode)})`;
    }
  });
  return codes;
}

export async function disable(userId: number): Promise<void> {
  await sql`UPDATE users SET totp_secret = NULL, totp_last_step = NULL WHERE id = ${userId}`;
  await sql`DELETE FROM recovery_codes WHERE user_id = ${userId}`;
}

// ---------- Login ----------

// Checks a code from the app or a recovery code. Each works only once.
export async function checkCode(userId: number, input: string): Promise<boolean> {
  const code = input.trim().replace(/\s/g, '');
  const [user] = await sql<{ totp_secret: string | null }[]>`SELECT totp_secret FROM users WHERE id = ${userId}`;
  if (!user?.totp_secret) return false;

  const step = matchingStep(user.totp_secret, code);
  if (step !== null) {
    // Only accepted if no code of this or a later step was used before
    const used = await sql`
      UPDATE users SET totp_last_step = ${step}
      WHERE id = ${userId} AND (totp_last_step IS NULL OR totp_last_step < ${step})
      RETURNING id
    `;
    return used.length > 0;
  }

  const recovery = await sql`
    DELETE FROM recovery_codes WHERE user_id = ${userId} AND code_hash = ${hashRecoveryCode(code)} RETURNING user_id
  `;
  return recovery.length > 0;
}

export async function status(userId: number): Promise<{ enabled: boolean; recoveryCodesLeft: number }> {
  const [row] = await sql<{ enabled: boolean; left: number }[]>`
    SELECT totp_secret IS NOT NULL AS enabled,
           (SELECT count(*)::int FROM recovery_codes WHERE user_id = ${userId}) AS left
    FROM users WHERE id = ${userId}
  `;
  return { enabled: row?.enabled ?? false, recoveryCodesLeft: row?.left ?? 0 };
}
