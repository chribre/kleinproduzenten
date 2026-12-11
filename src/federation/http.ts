// Talking to other servers: fetch ActivityPub documents and deliver activities.
//
// Every request is signed (see signatures.ts). GET requests are signed with the
// instance key, because some servers only answer signed requests.

import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { config } from '../config.ts';
import { getSettings } from '../admin/repository.ts';
import { instanceKeys } from './keys.ts';
import { ap, keyId } from './urls.ts';
import { signedHeaders } from './signatures.ts';

const ACCEPT = 'application/activity+json, application/ld+json; profile="https://www.w3.org/ns/activitystreams"';
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;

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

// Addresses inside private networks (this machine, the database container,
// the home router, cloud metadata). Other servers must never make us
// contact them, e.g. with an actor or inbox URL that points there.
const privateNetworks = new BlockList();
for (const [network, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) privateNetworks.addSubnet(network, prefix, 'ipv4');
for (const [network, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) privateNetworks.addSubnet(network, prefix, 'ipv6');

function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address); // IPv4 written as IPv6
  if (mapped) return privateNetworks.check(mapped[1]!, 'ipv4');
  return privateNetworks.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

// Does the host name lead to a public address? While developing on
// http://localhost private addresses are fine (two local test instances).
async function isPublicHost(hostname: string): Promise<boolean> {
  if (allowHttp) return true;
  try {
    const addresses = await lookup(hostname.replace(/^\[|\]$/g, ''), { all: true });
    return addresses.length > 0 && !addresses.some((entry) => isPrivateAddress(entry.address));
  } catch {
    return false; // unknown host
  }
}

// May we contact this URL at all?
export async function isAllowedUrl(uri: string): Promise<boolean> {
  if (!URL.canParse(uri)) return false;
  const url = new URL(uri);
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return false;
  return (await isDomainAllowed(url.host)) && isPublicHost(url.hostname);
}

// Only web links may be shown on pages (no "javascript:" or similar).
// With host: the link must also point to that server.
export function webUrl(value: unknown, host?: string): string {
  if (typeof value !== 'string' || !URL.canParse(value)) return '';
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  return host === undefined || url.host === host ? value : '';
}

// fetch() that checks every address first, also the target of a redirect
// (otherwise a server could redirect us into a private network)
async function checkedFetch(uri: string, init: (url: URL) => RequestInit): Promise<Response | null> {
  let url = new URL(uri);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    url.hash = '';
    if (!(await isAllowedUrl(url.href))) return null;
    const response = await fetch(url, { ...init(url), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) return response;
    url = new URL(location, url);
  }
  return null;
}

// Fetches a JSON document (actor, note, collection). Returns null on any problem.
export async function fetchJson(uri: string): Promise<Record<string, unknown> | null> {
  if (!URL.canParse(uri)) return null;
  const key = { id: keyId(ap.instance), privateKey: (await instanceKeys()).privateKey };
  try {
    const response = await checkedFetch(uri, (url) => ({ headers: { accept: ACCEPT, ...signedHeaders('GET', url, null, key) } }));
    if (!response?.ok) return null;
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
      redirect: 'manual', // an inbox that redirects is not followed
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
  try {
    const response = await checkedFetch(uri, () => ({ headers: { accept: 'application/jrd+json' } }));
    if (!response?.ok) return null;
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
