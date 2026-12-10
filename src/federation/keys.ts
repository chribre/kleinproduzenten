// RSA key pairs for signing requests to other servers.
//
// Every account and the instance itself get a key pair the first time it is
// needed. The public key is published in the actor document; other servers
// use it to check that a request really comes from us.

import { generateKeyPairSync } from 'node:crypto';
import { sql } from '../db.ts';

export type KeyPair = { publicKey: string; privateKey: string };

function newKeyPair(): KeyPair {
  return generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

export async function userKeys(userId: number): Promise<KeyPair> {
  const [row] = await sql<{ public_key: string | null; private_key: string | null }[]>`
    SELECT public_key, private_key FROM users WHERE id = ${userId}
  `;
  if (row?.public_key && row.private_key) return { publicKey: row.public_key, privateKey: row.private_key };
  const keys = newKeyPair();
  await sql`UPDATE users SET public_key = ${keys.publicKey}, private_key = ${keys.privateKey} WHERE id = ${userId}`;
  return keys;
}

export async function instanceKeys(): Promise<KeyPair> {
  const [row] = await sql<{ public_key: string | null; private_key: string | null }[]>`
    SELECT public_key, private_key FROM instance_settings WHERE id = 1
  `;
  if (row?.public_key && row.private_key) return { publicKey: row.public_key, privateKey: row.private_key };
  const keys = newKeyPair();
  await sql`UPDATE instance_settings SET public_key = ${keys.publicKey}, private_key = ${keys.privateKey} WHERE id = 1`;
  return keys;
}
