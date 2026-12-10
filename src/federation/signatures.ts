// HTTP Signatures: proving who sent a request.
//
// ActivityPub servers sign every request with the sender's private key
// (draft-cavage-http-signatures, as used by Mastodon). The receiver fetches
// the sender's public key and checks the signature.
//
// What is signed is a short text built from some request headers, e.g.
//   (request-target): post /ap/inbox
//   host: ernte.dorf-a.de
//   date: Tue, 10 Dec 2026 08:00:00 GMT
//   digest: SHA-256=<hash of the body>
// The digest ties the signature to the exact body.

import { createHash, createSign, createVerify } from 'node:crypto';

export function digest(body: string): string {
  return `SHA-256=${createHash('sha256').update(body).digest('base64')}`;
}

// Headers to add to an outgoing request (GET without body, POST with body)
export function signedHeaders(
  method: 'GET' | 'POST',
  url: URL,
  body: string | null,
  key: { id: string; privateKey: string },
): Record<string, string> {
  const headers: Record<string, string> = { host: url.host, date: new Date().toUTCString() };
  if (body !== null) headers['digest'] = digest(body);

  const names = ['(request-target)', ...Object.keys(headers)];
  const target = `${method.toLowerCase()} ${url.pathname}${url.search}`;
  const text = names.map((name) => `${name}: ${name === '(request-target)' ? target : headers[name]}`).join('\n');
  const signature = createSign('sha256').update(text).sign(key.privateKey, 'base64');

  headers['signature'] =
    `keyId="${key.id}",algorithm="rsa-sha256",headers="${names.join(' ')}",signature="${signature}"`;
  return headers;
}

export type ParsedSignature = { keyId: string; headers: string[]; signature: string };

// Signature header: keyId="…",algorithm="…",headers="…",signature="…"
export function parseSignature(header: string | undefined): ParsedSignature | null {
  if (!header) return null;
  const fields: Record<string, string> = {};
  for (const match of header.matchAll(/(\w+)="([^"]*)"/g)) fields[match[1]!] = match[2]!;
  if (!fields['keyId'] || !fields['signature']) return null;
  return {
    keyId: fields['keyId'],
    headers: (fields['headers'] ?? 'date').toLowerCase().split(' '),
    signature: fields['signature'],
  };
}

// Checks a signature against the public key of the claimed sender.
// requestHeaders: lower-case header names; target: "post /ap/inbox"
export function verifySignature(
  parsed: ParsedSignature,
  target: string,
  requestHeaders: Record<string, string>,
  publicKey: string,
): boolean {
  // Without these headers the signature would not protect what matters
  const required = requestHeaders['digest'] !== undefined ? ['(request-target)', 'host', 'date', 'digest'] : ['(request-target)', 'host', 'date'];
  if (!required.every((name) => parsed.headers.includes(name))) return false;

  // Reject old requests (replay protection): at most 12 hours apart
  const date = Date.parse(requestHeaders['date'] ?? '');
  if (!Number.isFinite(date) || Math.abs(Date.now() - date) > 12 * 60 * 60 * 1000) return false;

  const lines = [];
  for (const name of parsed.headers) {
    const value = name === '(request-target)' ? target : requestHeaders[name];
    if (value === undefined) return false;
    lines.push(`${name}: ${value}`);
  }
  try {
    return createVerify('sha256').update(lines.join('\n')).verify(publicKey, parsed.signature, 'base64');
  } catch {
    return false; // malformed key or signature
  }
}
