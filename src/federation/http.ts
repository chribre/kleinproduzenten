// Talking to other servers: fetch ActivityPub documents and deliver activities.
//
// Every request is signed (see signatures.ts). GET requests are signed with the
// instance key, because some servers only answer signed requests.

import { config } from '../config.ts';
import { getSettings } from '../admin/repository.ts';
import { instanceKeys } from './keys.ts';
import { ap, keyId } from './urls.ts';
import { signedHeaders } from './signatures.ts';

const ACCEPT = 'application/activity+json, application/ld+json; profile="https://www.w3.org/ns/activitystreams"';
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 1024 * 1024;

// Only https, except while developing on http://localhost
const allowHttp = config.publicUrl.startsWith('http://');

// Domains blocked by the admins (instance settings), one per line.
// A blocked domain also blocks its subdomains.
export async function isBlockedDomain(host: string): Promise<boolean> {
  const { blocked_domains } = await getSettings();
  const name = host.toLowerCase().replace(/:\d+$/, '');
  return blocked_domains
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .some((blocked) => blocked !== '' && (name === blocked || name.endsWith(`.${blocked}`)));
}

// May we contact this URL at all?
export async function isAllowedUrl(uri: string): Promise<boolean> {
  if (!URL.canParse(uri)) return false;
  const url = new URL(uri);
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return false;
  return !(await isBlockedDomain(url.host));
}

// Fetches a JSON document (actor, note, collection). Returns null on any problem.
export async function fetchJson(uri: string): Promise<Record<string, unknown> | null> {
  if (!(await isAllowedUrl(uri))) return null;
  const url = new URL(uri);
  url.hash = '';
  const key = { id: keyId(ap.instance), privateKey: (await instanceKeys()).privateKey };
  try {
    const response = await fetch(url, {
      headers: { accept: ACCEPT, ...signedHeaders('GET', url, null, key) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'follow',
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (text.length > MAX_BYTES) return null;
    const json: unknown = JSON.parse(text);
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null;
  } catch {
    return null; // network error, timeout or invalid JSON
  }
}

// Sends an activity to an inbox. Returns the HTTP status (0 = network error).
export async function postActivity(inbox: string, body: string, key: { id: string; privateKey: string }): Promise<number> {
  if (!(await isAllowedUrl(inbox))) return 410; // treated as "gone": not retried
  const url = new URL(inbox);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/activity+json', ...signedHeaders('POST', url, body, key) },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.status;
  } catch {
    return 0;
  }
}

// WebFinger: finds the actor URL for a handle like "instanz@ernte.dorf-a.de"
export async function webfinger(handle: string): Promise<string | null> {
  const [user, host] = handle.replace(/^@/, '').split('@');
  if (!user || !host) return null;
  const scheme = allowHttp && /^localhost(:\d+)?$/.test(host) ? 'http' : 'https';
  const uri = `${scheme}://${host}/.well-known/webfinger?resource=acct:${encodeURIComponent(`${user}@${host}`)}`;
  if (!(await isAllowedUrl(uri))) return null;
  try {
    const response = await fetch(uri, { headers: { accept: 'application/jrd+json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const json = (await response.json()) as { links?: { rel?: string; type?: string; href?: string }[] };
    const self = json.links?.find((link) => link.rel === 'self' && link.type?.includes('activity+json'));
    return self?.href ?? null;
  } catch {
    return null;
  }
}
