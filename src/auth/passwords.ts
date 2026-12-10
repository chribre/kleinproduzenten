// Storing and checking passwords.
//
// We never store the password itself, only a hash from which it cannot be
// recovered. scrypt (built into Node.js) is deliberately slow, so attackers
// cannot try millions of passwords per second.
//
// Stored format: "scrypt$<salt>$<hash>" (both hex). The salt is random per
// account, so equal passwords give different hashes.

import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const KEY_LENGTH = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [method, saltHex, hashHex] = stored.split('$');
  if (method !== 'scrypt' || !saltHex || !hashHex) return false;

  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length);

  // timingSafeEqual always takes the same time, so response times reveal
  // nothing about the password.
  return timingSafeEqual(expected, actual);
}
