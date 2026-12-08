// Passwörter sicher speichern und prüfen.
//
// Wir speichern nie das Passwort selbst, sondern nur einen "Hash": eine
// Zeichenkette, aus der man das Passwort nicht zurückrechnen kann.
// Dafür nutzen wir scrypt aus Node.js. Das Verfahren ist absichtlich langsam,
// damit Angreifende nicht Millionen Passwörter pro Sekunde durchprobieren können.
//
// Gespeichertes Format: "scrypt$<salt>$<hash>" (beides als Hex-Text).
// Das Salt ist eine Zufallszahl pro Konto, damit gleiche Passwörter
// unterschiedliche Hashes ergeben.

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

  // timingSafeEqual vergleicht immer gleich lange, damit man aus der
  // Antwortzeit nichts über das Passwort ablesen kann.
  return timingSafeEqual(expected, actual);
}
