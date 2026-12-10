// ActivityPub endpoints: how other servers find and talk to this instance.
//
//   GET  /.well-known/webfinger?resource=acct:name@host   find an actor by handle
//   GET  /.well-known/nodeinfo, /nodeinfo/2.1             software and usage info
//   GET  /ap/u/:username            account as actor (Person), also /:username with an AP Accept header
//   GET  /ap/u/:username/outbox     its current offers
//   GET  /ap/u/:username/followers  number of remote followers
//   GET  /ap/instanz                the instance as actor (Group), with outbox and followers
//   GET  /ap/angebote/:id           an offer as Note, also /:username/:id with an AP Accept header
//   GET  /ap/neuigkeiten/:id        a news post as Article
//   POST /ap/inbox, /ap/instanz/inbox, /ap/u/:username/inbox   incoming activities

import { Hono, type Context } from 'hono';
import { sql } from '../db.ts';
import { config } from '../config.ts';
import { getProfile } from '../users/profile.ts';
import { findActiveOffersOfUsername, findOffersOnMap, getOffer } from '../offers/repository.ts';
import { getLogoPath, getNews, getSettings } from '../admin/repository.ts';
import { instanceKeys, userKeys } from './keys.ts';
import { collection, CONTEXT, instanceActor, newsArticle, offerNote, personActor } from './objects.ts';
import { actorForKey } from './actors.ts';
import { digest, parseSignature, verifySignature } from './signatures.ts';
import { isDomainAllowed } from './http.ts';
import { handleActivity } from './inbox.ts';
import { ap, INSTANCE_USERNAME, localHost } from './urls.ts';

export const federationRoutes = new Hono();

const USERNAME = '[a-z0-9_]{3,30}';

function activityJson(c: Context, body: unknown) {
  return c.body(JSON.stringify(body), 200, { 'content-type': 'application/activity+json; charset=utf-8' });
}

// Does the client want ActivityPub JSON instead of an HTML page?
function wantsActivityJson(c: Context): boolean {
  const accept = c.req.header('accept') ?? '';
  return accept.includes('application/activity+json') || accept.includes('application/ld+json');
}

// ---------- Discovery ----------

federationRoutes.get('/.well-known/webfinger', async (c) => {
  const match = /^acct:([a-z0-9_]+)@(.+)$/i.exec(c.req.query('resource') ?? '');
  if (!match || match[2]!.toLowerCase() !== localHost) return c.json({ error: 'not found' }, 404);
  const name = match[1]!.toLowerCase();

  let actorUri: string;
  let profilePage: string;
  if (name === INSTANCE_USERNAME) {
    actorUri = ap.instance;
    profilePage = ap.page('/');
  } else {
    if (!(await getProfile(name))) return c.json({ error: 'not found' }, 404);
    actorUri = ap.user(name);
    profilePage = ap.page(`/${name}`);
  }
  return c.body(
    JSON.stringify({
      subject: `acct:${name}@${localHost}`,
      aliases: [actorUri, profilePage],
      links: [
        { rel: 'self', type: 'application/activity+json', href: actorUri },
        { rel: 'http://webfinger.net/rel/profile-page', type: 'text/html', href: profilePage },
      ],
    }),
    200,
    { 'content-type': 'application/jrd+json; charset=utf-8' },
  );
});

federationRoutes.get('/.well-known/nodeinfo', (c) =>
  c.json({ links: [{ rel: 'http://nodeinfo.diaspora.software/ns/schema/2.1', href: ap.page('/nodeinfo/2.1') }] }),
);

federationRoutes.get('/nodeinfo/2.1', async (c) => {
  const [counts] = await sql<{ users: number; offers: number }[]>`
    SELECT (SELECT count(*)::int FROM users WHERE status = 'active') AS users,
           (SELECT count(*)::int FROM offers WHERE status = 'active' AND ends_at > now()) AS offers
  `;
  const settings = await getSettings();
  return c.json({
    version: '2.1',
    software: { name: 'kleinproduzenten', version: '0.1.0', repository: 'https://github.com/chribre/kleinproduzenten' },
    protocols: ['activitypub'],
    services: { inbound: [], outbound: [] },
    openRegistrations: settings.registration_mode === 'offen',
    usage: { users: { total: counts!.users }, localPosts: counts!.offers },
    metadata: { nodeName: config.instanceName },
  });
});

// ---------- Actors and objects ----------

async function userActor(c: Context, username: string) {
  const profile = await getProfile(username);
  if (!profile) return c.json({ error: 'not found' }, 404);
  return activityJson(c, personActor(profile, (await userKeys(profile.id)).publicKey));
}

federationRoutes.get(`/ap/u/:username{${USERNAME}}`, (c) => userActor(c, c.req.param('username')));

federationRoutes.get(`/ap/u/:username{${USERNAME}}/outbox`, async (c) => {
  const username = c.req.param('username');
  if (!(await getProfile(username))) return c.json({ error: 'not found' }, 404);
  const notes = (await findActiveOffersOfUsername(username, null)).map(offerNote);
  return activityJson(c, collection(ap.userOutbox(username), notes, notes.length));
});

federationRoutes.get(`/ap/u/:username{${USERNAME}}/followers`, async (c) => {
  const profile = await getProfile(c.req.param('username'));
  if (!profile) return c.json({ error: 'not found' }, 404);
  const [row] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM remote_followers WHERE user_id = ${profile.id}`;
  return activityJson(c, collection(ap.userFollowers(profile.username), null, row!.count));
});

federationRoutes.get('/ap/instanz', async (c) => activityJson(c, instanceActor((await instanceKeys()).publicKey, await getLogoPath())));

federationRoutes.get('/ap/instanz/outbox', async (c) => {
  const notes = (await findOffersOnMap({}, null)).map(offerNote);
  return activityJson(c, collection(ap.instanceOutbox, notes, notes.length));
});

federationRoutes.get('/ap/instanz/followers', async (c) => {
  const [row] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM remote_followers WHERE user_id IS NULL`;
  return activityJson(c, collection(ap.instanceFollowers, null, row!.count));
});

async function offerObject(c: Context, id: number) {
  const offer = await getOffer(id);
  if (!offer || !offer.is_active || offer.group_id !== null) return c.json({ error: 'not found' }, 404);
  return activityJson(c, { '@context': CONTEXT, ...offerNote(offer) });
}

federationRoutes.get('/ap/angebote/:id{[0-9]+}', (c) => offerObject(c, Number(c.req.param('id'))));

federationRoutes.get('/ap/neuigkeiten/:id{[0-9]+}', async (c) => {
  const news = await getNews(Number(c.req.param('id')));
  if (!news) return c.json({ error: 'not found' }, 404);
  return activityJson(c, { '@context': CONTEXT, ...newsArticle(news) });
});

// Provider and offer pages answer with JSON when asked for ActivityPub
// (Mastodon does this when someone pastes the page address into its search).
federationRoutes.get(`/:username{${USERNAME}}`, async (c, next) => {
  if (!wantsActivityJson(c)) return next();
  return userActor(c, c.req.param('username'));
});

federationRoutes.get(`/:username{${USERNAME}}/:id{[0-9]+}`, async (c, next) => {
  if (!wantsActivityJson(c)) return next();
  return offerObject(c, Number(c.req.param('id')));
});

// ---------- Inbox ----------

async function inbox(c: Context) {
  const body = await c.req.text();
  if (body.length > 1024 * 1024) return c.text('too large', 413);

  // 1. Signature present and body unchanged?
  const parsed = parseSignature(c.req.header('signature'));
  const headers: Record<string, string> = {};
  c.req.raw.headers.forEach((value, name) => (headers[name.toLowerCase()] = value));
  if (!parsed || headers['digest'] !== digest(body)) return c.text('invalid signature', 401);
  if (!URL.canParse(parsed.keyId) || !(await isDomainAllowed(new URL(parsed.keyId).host))) return c.text('blocked', 403);

  // 2. Who signed it? Unknown or deleted actors are silently ignored.
  let sender = await actorForKey(parsed.keyId);
  if (!sender) return c.text('accepted', 202);

  // 3. Check the signature; if it fails, the actor may have a new key
  const url = new URL(c.req.url);
  const target = `post ${url.pathname}${url.search}`;
  if (!verifySignature(parsed, target, headers, sender.public_key)) {
    sender = await actorForKey(parsed.keyId, { refresh: true });
    if (!sender || !verifySignature(parsed, target, headers, sender.public_key)) return c.text('invalid signature', 401);
  }

  // 4. Handle the activity
  let incoming: unknown;
  try {
    incoming = JSON.parse(body);
  } catch {
    return c.text('invalid JSON', 400);
  }
  if (incoming && typeof incoming === 'object') {
    await handleActivity(incoming as Record<string, unknown>, sender);
  }
  return c.text('accepted', 202);
}

federationRoutes.post('/ap/inbox', inbox);
federationRoutes.post('/ap/instanz/inbox', inbox);
federationRoutes.post(`/ap/u/:username{${USERNAME}}/inbox`, inbox);
