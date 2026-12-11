// The web application: wires all parts together.
//
// Order matters: middleware (runs before every request) first, then the
// routes. This file does not start a server, so tests can call the app
// directly. The server is started in server.ts.

import { Hono, type Context, type Next } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { csrf } from 'hono/csrf';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import { config } from './config.ts';
import { allowHttp } from './federation/http.ts';
import { loadUser } from './auth/sessions.ts';
import { getSettings } from './admin/repository.ts';
import { authRoutes } from './auth/routes.ts';
import { emailRoutes } from './auth/email-routes.ts';
import { accountRoutes } from './auth/account-routes.ts';
import { offerRoutes } from './offers/routes.ts';
import { userRoutes } from './users/routes.ts';
import { messageRoutes } from './messages/routes.ts';
import { siteRoutes } from './site/routes.ts';
import { placeSearchRoutes } from './site/place-search.ts';
import { adminRoutes } from './admin/routes.ts';
import { moderationRoutes } from './moderation/routes.ts';
import { federationRoutes } from './federation/routes.ts';
import { groupRoutes } from './groups/routes.ts';
import { layout, notFound } from './views/layout.ts';

export const app = new Hono();

// Offer photos (uploads, sample images) may be shown by other instances
// (federation): allow loading them from other sites. Registered before the
// security headers so it runs after them and replaces their "same-origin".
const sharedImages = async (c: Context, next: Next) => {
  await next();
  c.header('Cross-Origin-Resource-Policy', 'cross-origin');
};
app.use('/uploads/*', sharedImages);
app.use('/static/beispiele/*', sharedImages);

// Security headers (e.g. the page may not be embedded in other sites).
// The Content Security Policy tells the browser where a page may load things
// from. Scripts only from this server and never inside the HTML, so even
// text that slipped through cannot run as JavaScript. The exceptions are
// those in docs/funktionen.md ("Was die Seite lädt"):
//   map tiles, symbols and fonts  from the server of the map style (OpenFreeMap)
//   photos                        from other instances (any https server)
// The map library starts its helper (worker) from a blob: address, and pages
// set computed colours in style="…" attributes.
const mapServers = [...new Set([config.mapStyleUrl, config.mapStyleDarkUrl].map((url) => new URL(url).origin))];
const photoSources = allowHttp ? ['https:', 'http:'] : ['https:'];
app.use(secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    styleSrcAttr: ["'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:', ...photoSources],
    connectSrc: ["'self'", ...mapServers],
    workerSrc: ["'self'", 'blob:'],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
}));

// CSRF protection: forms may only be submitted from our own site.
app.use(csrf({ origin: config.publicUrl }));

// Request size limit: 25 MB (several images at once)
app.use(bodyLimit({ maxSize: 25 * 1024 * 1024, onError: (c) => c.text('Die Dateien sind zu groß (höchstens 25 MB zusammen).', 413) }));

// Own static files (CSS, small scripts) and the map library from node_modules
app.use('/static/*', serveStatic({ root: './public', rewriteRequestPath: (p) => p.replace(/^\/static/, '') }));
app.use('/vendor/*', serveStatic({ root: './node_modules/maplibre-gl/dist', rewriteRequestPath: (p) => p.replace(/^\/vendor/, '') }));

// Load the signed-in user for every request
app.use(loadUser);

// Private instance (setting in /admin): no federation at all, and without
// login only the pages needed to sign in. Static files above stay open.
const OPEN_PAGES = ['/anmelden', '/anmelden/code', '/registrieren', '/registrieren/adresse', '/ueber', '/instanz.css', '/manifest.webmanifest',
  '/email-bestaetigen', '/passwort-vergessen', '/passwort-neu'];
app.use(async (c, next) => {
  if (!(await getSettings()).is_private) return next();
  const path = c.req.path;
  const accept = c.req.header('accept') ?? '';
  const isFederation = /^\/(ap|\.well-known|nodeinfo)(\/|$)/.test(path) || /activity\+json|ld\+json/.test(accept);
  if (isFederation) return c.notFound();
  if (c.get('user') || OPEN_PAGES.includes(path) || path.startsWith('/logo/')) return next();
  return c.redirect('/anmelden');
});

// Uploaded images (after the check above: private instances keep them private)
app.use('/uploads/*', serveStatic({ root: config.uploadDir, rewriteRequestPath: (p) => p.replace(/^\/uploads/, '') }));

// Federation first: it answers ActivityPub requests to /username itself
app.route('/', federationRoutes);
app.route('/', authRoutes);
app.route('/', emailRoutes);
app.route('/', accountRoutes);
app.route('/', offerRoutes);
app.route('/', messageRoutes);
app.route('/', siteRoutes);
app.route('/', placeSearchRoutes);
app.route('/', adminRoutes);
app.route('/', moderationRoutes);
app.route('/', groupRoutes);
// Last: /username matches almost any path (see users/routes.ts)
app.route('/', userRoutes);

app.notFound((c) => c.html(layout({ title: 'Nicht gefunden', user: c.get('user') ?? null, body: notFound() }), 404));

app.onError((error, c) => {
  // Intentional HTTP errors (e.g. 403 from CSRF protection) pass through unchanged
  if (error instanceof HTTPException) return error.getResponse();

  console.error(error);
  return c.text('Es ist ein Fehler aufgetreten. Bitte später erneut versuchen.', 500);
});
