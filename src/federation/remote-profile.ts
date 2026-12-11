// The page of a provider on another instance, fetched live from there.
//
// Nothing is stored: the actor (name, description, picture) and the current
// offers from its outbox are read each time the page is opened. Only signed-in
// people can open it, so visitors cannot make this server fetch anything.

import { webfinger, fetchJson } from './http.ts';
import { fetchOutboxNotes } from './inbox.ts';
import { htmlToText } from './messages.ts';
import { imageUrl, parseOffer, type ParsedOffer } from './remote-offers.ts';

export type RemoteProfile = {
  uri: string;
  handle: string; // "name@host"
  domain: string;
  name: string;
  bio: string;
  url: string; // their page on the other instance
  icon: string; // picture from their server, or ''
  offers: ParsedOffer[];
};

export async function loadRemoteProfile(handle: string): Promise<RemoteProfile | null> {
  const uri = await webfinger(handle);
  const actor = uri ? await fetchJson(uri) : null;
  if (!uri || !actor || actor['id'] !== uri) return null;
  const domain = new URL(uri).host;

  const now = Date.now();
  const offers = (await fetchOutboxNotes(actor))
    .map((note) => parseOffer(note, domain))
    .filter((offer): offer is ParsedOffer => offer !== null && offer.attributed_to === uri && offer.ends_at.getTime() > now)
    .sort((a, b) => b.published.getTime() - a.published.getTime());

  const url = typeof actor['url'] === 'string' && URL.canParse(actor['url']) && new URL(actor['url']).host === domain
    ? actor['url'] : uri;
  const username = typeof actor['preferredUsername'] === 'string' ? actor['preferredUsername'] : handle.split('@')[0]!;
  return {
    uri,
    handle: `${username}@${domain}`,
    domain,
    name: (typeof actor['name'] === 'string' && actor['name'].trim()) || username,
    bio: htmlToText(typeof actor['summary'] === 'string' ? actor['summary'] : '').trim(),
    url,
    icon: imageUrl(actor, domain, 'icon'),
    offers,
  };
}
