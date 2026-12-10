// Tests for the code calculation of two-factor login (src/auth/two-factor.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';

// two-factor.ts loads the database module, which needs a URL (it does not connect)
process.env['DATABASE_URL'] ??= 'postgres://unused@localhost/unused';
const { base32Decode, base32Encode, matchingStep, totpCode } = await import('../src/auth/two-factor.ts');

test('base32 as authenticator apps expect it (RFC 4648)', () => {
  assert.equal(base32Encode(Buffer.from('foobar')), 'MZXW6YTBOI');
  assert.equal(base32Decode('MZXW6YTBOI').toString(), 'foobar');
  assert.equal(base32Decode('mzxw 6ytb oi').toString(), 'foobar'); // spaces and lower case are fine
});

test('codes match the examples of RFC 6238', () => {
  const secret = Buffer.from('12345678901234567890');
  // The RFC lists 8 digits; apps use the last 6
  assert.equal(totpCode(secret, Math.floor(59 / 30)), '287082');
  assert.equal(totpCode(secret, Math.floor(1111111109 / 30)), '081804');
  assert.equal(totpCode(secret, Math.floor(1234567890 / 30)), '005924');
});

test('a code is valid in its 30 seconds and one step before and after', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  const now = 1234567890 * 1000;
  const step = Math.floor(1234567890 / 30);
  assert.equal(matchingStep(secret, '005924', now), step);
  assert.equal(matchingStep(secret, '005924', now + 30_000), step); // phone clock a bit behind
  assert.equal(matchingStep(secret, '005924', now + 90_000), null); // too old
  assert.equal(matchingStep(secret, '123456', now), null);
  assert.equal(matchingStep(secret, 'abc', now), null);
});
