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
export const allowHttp = config.publicUrl.startsWith('http://');

// Is a host on a list of domains (one per line)? A domain includes its subdomains.
function onList(host: string, list: string): boolean {
  const name = host.toLowerCase().replace(/:\d+$/, '');
  return list
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .some((domain) => domain !== '' && (name === domain || name.endsWith(`.${domain}`)));
}

// The admins' rule (instance settings): all servers except blocked ones,
// or only allowed ones. Blocked domains are always blocked.
// A private instance talks to no other server.
export async function isDomainAllowed(host: string): Promise<boolean> {
  const settings = await getSettings();
  if (settings.is_private) return false;
  if (onList(host, settings.blocked_domains)) return false;
  return settings.federation_mode === 'blocklist' || onList(host, settings.allowed_domains);
}

// May we contact this URL at all?
export async function isAllowedUrl(uri: string): Promise<boolean> {
  if (!URL.canParse(uri)) return false;
  const url = new URL(uri);
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return false;
  return isDomainAllowed(url.host);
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

// Does this server run Kleinproduzenten? Read from its NodeInfo
// (https://nodeinfo.diaspora.software), which Mastodon and others publish too.
export async function isKleinproduzentenServer(origin: string): Promise<boolean> {
  const index = await fetchJson(`${origin}/.well-known/nodeinfo`);
  const links = Array.isArray(index?.['links']) ? (index!['links'] as { href?: unknown }[]) : [];
  for (const link of links) {
    if (typeof link.href !== 'string' || !URL.canParse(link.href) || new URL(link.href).origin !== origin) continue;
    const info = await fetchJson(link.href);
    const software = info?.['software'] as { name?: unknown } | undefined;
    if (software?.name === 'kleinproduzenten') return true;
  }
  return false;
}
