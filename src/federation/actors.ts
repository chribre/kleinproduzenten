// Actors on other servers: fetch, cache and look up.
//
// We keep a copy of each remote actor (name, inbox, public key) in the table
// remote_actors and refresh it at most once a day, or when a signature check
// fails (the actor may have a new key).

import { sql } from '../db.ts';
import { fetchJson } from './http.ts';

export type RemoteActor = {
  id: number;
  uri: string;
  domain: string;
  type: string;
  username: string;
  name: string;
  url: string;
  inbox: string;
  shared_inbox: string | null;
  public_key: string;
};

const columns = sql`id, uri, domain, type, username, name, url, inbox, shared_inbox, public_key`;

// A string field of a JSON document, or '' if missing
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// Some servers give "url" as an object or a list of links
function firstUrl(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return firstUrl(value[0]);
  if (value && typeof value === 'object') return text((value as { href?: unknown }).href);
  return '';
}

// Only http(s) links are shown on pages (no "javascript:" or similar)
function webUrl(value: string): string {
  return URL.canParse(value) && ['https:', 'http:'].includes(new URL(value).protocol) ? value : '';
}

export async function getRemoteActor(uri: string, options: { refresh?: boolean } = {}): Promise<RemoteActor | null> {
  if (!options.refresh) {
    const [cached] = await sql<RemoteActor[]>`
      SELECT ${columns} FROM remote_actors WHERE uri = ${uri} AND fetched_at > now() - interval '1 day'
    `;
    if (cached) return cached;
  }

  const doc = await fetchJson(uri);
  if (!doc || text(doc['id']) !== uri) return null;
  const key = (Array.isArray(doc['publicKey']) ? doc['publicKey'][0] : doc['publicKey']) as Record<string, unknown> | undefined;
  const endpoints = doc['endpoints'] as Record<string, unknown> | undefined;
  const actor = {
    uri,
    domain: new URL(uri).host,
    type: text(doc['type']),
    username: text(doc['preferredUsername']),
    name: text(doc['name']) || text(doc['preferredUsername']),
    url: webUrl(firstUrl(doc['url'])) || uri,
    inbox: text(doc['inbox']),
    shared_inbox: text(endpoints?.['sharedInbox']) || null,
    public_key: text(key?.['publicKeyPem']),
  };
  if (!actor.inbox || !actor.public_key) return null;

  const [saved] = await sql<RemoteActor[]>`
    INSERT INTO remote_actors ${sql(actor)}
    ON CONFLICT (uri) DO UPDATE SET
      type = EXCLUDED.type, username = EXCLUDED.username, name = EXCLUDED.name, url = EXCLUDED.url,
      inbox = EXCLUDED.inbox, shared_inbox = EXCLUDED.shared_inbox, public_key = EXCLUDED.public_key,
      fetched_at = now()
    RETURNING ${columns}
  `;
  return saved!;
}

// The actor that owns a key. keyId is usually "<actor>#main-key"; some servers
// publish the key as its own document with an "owner".
export async function actorForKey(keyIdUri: string, options: { refresh?: boolean } = {}): Promise<RemoteActor | null> {
  const actorUri = keyIdUri.split('#')[0]!;
  const actor = await getRemoteActor(actorUri, options);
  if (actor) return actor;
  const keyDoc = await fetchJson(actorUri);
  const owner = text(keyDoc?.['owner']);
  return owner ? getRemoteActor(owner, options) : null;
}
