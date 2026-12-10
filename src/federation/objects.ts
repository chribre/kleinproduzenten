// The JSON documents this instance publishes: actors, offers, news, activities.
//
// Format: ActivityStreams 2.0 (https://www.w3.org/TR/activitystreams-core/).
// Offers are "Note" objects, so Mastodon shows them as normal posts. A few
// extra fields (category, price, plain description) let other Kleinproduzenten
// instances show them on their map.

import { config } from '../config.ts';
import type { Offer } from '../offers/repository.ts';
import { formatPrice } from '../offers/format.ts';
import { logoUrl, uploadUrl } from '../uploads.ts';
import { renderMarkdown } from '../news/markdown.ts';
import type { News } from '../admin/repository.ts';
import { ap, keyId, INSTANCE_USERNAME } from './urls.ts';

export const PUBLIC = 'https://www.w3.org/ns/activitystreams#Public';

// JSON-LD context: the ActivityStreams vocabulary, the key format, and our own terms
export const CONTEXT = [
  'https://www.w3.org/ns/activitystreams',
  'https://w3id.org/security/v1',
  {
    kp: 'urn:kleinproduzenten:',
    category: 'kp:category',
    price: 'kp:price',
    free: 'kp:free',
    description: 'kp:description',
  },
];

type Json = Record<string, unknown>;

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function publicKey(actorUri: string, pem: string): Json {
  return { id: keyId(actorUri), owner: actorUri, publicKeyPem: pem };
}

export function personActor(
  user: { username: string; display_name: string; bio: string; avatar_path: string | null },
  publicKeyPem: string,
): Json {
  const id = ap.user(user.username);
  return {
    '@context': CONTEXT,
    id,
    type: 'Person',
    preferredUsername: user.username,
    name: user.display_name,
    summary: user.bio ? `<p>${escapeHtml(user.bio)}</p>` : '',
    url: ap.page(`/${user.username}`),
    inbox: ap.userInbox(user.username),
    outbox: ap.userOutbox(user.username),
    followers: ap.userFollowers(user.username),
    endpoints: { sharedInbox: ap.sharedInbox },
    manuallyApprovesFollowers: false,
    discoverable: true,
    ...(user.avatar_path ? { icon: { type: 'Image', url: ap.page(uploadUrl(user.avatar_path)) } } : {}),
    publicKey: publicKey(id, publicKeyPem),
  };
}

export function instanceActor(publicKeyPem: string, logoPath: string | null): Json {
  return {
    '@context': CONTEXT,
    id: ap.instance,
    type: 'Group',
    preferredUsername: INSTANCE_USERNAME,
    name: config.instanceName,
    summary: '<p>Alle Angebote und Neuigkeiten dieser Instanz.</p>',
    url: ap.page('/'),
    inbox: ap.instanceInbox,
    outbox: ap.instanceOutbox,
    followers: ap.instanceFollowers,
    endpoints: { sharedInbox: ap.sharedInbox },
    manuallyApprovesFollowers: false,
    discoverable: true,
    ...(logoPath ? { icon: { type: 'Image', mediaType: 'image/png', url: ap.page(logoUrl(logoPath, '512')) } } : {}),
    publicKey: publicKey(ap.instance, publicKeyPem),
  };
}

// An offer as a Note. Only the public (usually coarsened) location is included.
export function offerNote(offer: Offer): Json {
  const price = formatPrice(offer);
  const lines = [
    `<p><strong>${escapeHtml(offer.title)}</strong></p>`,
    `<p>${escapeHtml([price, offer.place_name].filter(Boolean).join(' · '))}</p>`,
    offer.description ? `<p>${escapeHtml(offer.description)}</p>` : '',
    `<p><a href="${ap.page(`/${offer.username}/${offer.id}`)}">Zum Angebot</a></p>`,
  ];
  return {
    id: ap.offer(offer.id),
    type: 'Note',
    attributedTo: ap.user(offer.username),
    to: [PUBLIC],
    cc: [ap.userFollowers(offer.username)],
    name: offer.title,
    content: lines.join(''),
    url: ap.page(`/${offer.username}/${offer.id}`),
    published: offer.created_at.toISOString(),
    endTime: offer.ends_at.toISOString(),
    location: { type: 'Place', name: offer.place_name, latitude: offer.lat, longitude: offer.lon },
    category: offer.category,
    price,
    free: offer.price_type === 'free',
    description: offer.description,
    ...(offer.image_path
      ? { attachment: [{ type: 'Image', mediaType: imageType(offer.image_path), url: ap.page(uploadUrl(offer.image_path)) }] }
      : {}),
  };
}

function imageType(path: string): string {
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

export function newsArticle(news: News): Json {
  return {
    id: ap.news(news.id),
    type: 'Article',
    attributedTo: ap.instance,
    to: [PUBLIC],
    cc: [ap.instanceFollowers],
    name: news.title,
    content: renderMarkdown(news.body),
    url: ap.page(`/neuigkeiten/${news.id}`),
    published: news.created_at.toISOString(),
  };
}

// An activity wrapping an object (Create, Update, Delete, Announce, Follow, Accept, Undo)
export function activity(type: string, actor: string, object: unknown, extra: Json = {}): Json {
  return { '@context': CONTEXT, id: ap.newActivity(), type, actor, object, ...extra };
}

// An ordered collection, e.g. an outbox or a followers list
export function collection(id: string, items: unknown[] | null, totalItems: number): Json {
  return {
    '@context': CONTEXT,
    id,
    type: 'OrderedCollection',
    totalItems,
    ...(items ? { orderedItems: items } : {}),
  };
}
