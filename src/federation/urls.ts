// Addresses (URIs) of everything this instance publishes via ActivityPub.
//
// ActivityPub identifies every actor and object by a URL. All of them live
// under /ap/ so they do not clash with the normal pages.

import { randomUUID } from 'node:crypto';
import { config } from '../config.ts';

const base = config.publicUrl;

// Host name of this instance, e.g. "ernte.dorf-a.de" (with port in development)
export const localHost = new URL(base).host;

// The instance itself is an actor too ("Group"), so other instances and
// Mastodon users can follow all offers of this instance at once.
export const INSTANCE_USERNAME = 'instanz';

export const ap = {
  user: (username: string) => `${base}/ap/u/${username}`,
  userInbox: (username: string) => `${base}/ap/u/${username}/inbox`,
  userOutbox: (username: string) => `${base}/ap/u/${username}/outbox`,
  userFollowers: (username: string) => `${base}/ap/u/${username}/followers`,
  instance: `${base}/ap/instanz`,
  instanceInbox: `${base}/ap/instanz/inbox`,
  instanceOutbox: `${base}/ap/instanz/outbox`,
  instanceFollowers: `${base}/ap/instanz/followers`,
  sharedInbox: `${base}/ap/inbox`,
  offer: (id: number) => `${base}/ap/angebote/${id}`,
  news: (id: number) => `${base}/ap/neuigkeiten/${id}`,
  // Direct messages are private: fetching one gives 404, like activities
  message: (id: number) => `${base}/ap/nachrichten/${id}`,
  // Activities get a unique id; they are not stored, so fetching one gives 404
  newActivity: () => `${base}/ap/aktivitaeten/${randomUUID()}`,
  // Absolute URL of a page or file of this instance
  page: (path: string) => `${base}${path}`,
};

// Key id: the actor URL plus "#main-key" (as Mastodon does it)
export function keyId(actorUri: string): string {
  return `${actorUri}#main-key`;
}

// Does this URL belong to this instance?
export function isLocal(uri: string): boolean {
  return URL.canParse(uri) && new URL(uri).host === localHost;
}
