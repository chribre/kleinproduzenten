// Die Web-Anwendung: setzt alle Teile zusammen.
//
// Reihenfolge ist wichtig: Middleware (läuft vor jeder Anfrage) zuerst,
// danach die Seiten. app.ts startet keinen Server, damit Tests die App
// direkt aufrufen können. Gestartet wird sie in server.ts.

import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { csrf } from 'hono/csrf';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import { config } from './config.ts';
import { loadUser } from './auth/sessions.ts';
import { authRoutes } from './auth/routes.ts';
import { offerRoutes } from './offers/routes.ts';
import { userRoutes } from './users/routes.ts';
import { messageRoutes } from './messages/routes.ts';
import { siteRoutes } from './site/routes.ts';
import { adminRoutes } from './admin/routes.ts';
import { moderationRoutes } from './moderation/routes.ts';
import { layout, notFound } from './views/layout.ts';

export const app = new Hono();

// Sicherheits-Kopfzeilen (z. B. dass die Seite nicht in fremde Seiten eingebettet wird)
app.use(secureHeaders({ contentSecurityPolicy: undefined }));

// Schutz vor CSRF: Formulare dürfen nur von unserer eigenen Seite abgeschickt werden.
app.use(csrf({ origin: config.publicUrl }));

// Anfragen dürfen höchstens 25 MB groß sein (mehrere Bilder auf einmal)
app.use(bodyLimit({ maxSize: 25 * 1024 * 1024, onError: (c) => c.text('Die Dateien sind zu groß (höchstens 25 MB zusammen).', 413) }));

// Eigene Dateien (CSS, kleine Skripte) und die Kartenbibliothek
app.use('/static/*', serveStatic({ root: './public', rewriteRequestPath: (p) => p.replace(/^\/static/, '') }));
app.use('/vendor/*', serveStatic({ root: './node_modules/maplibre-gl/dist', rewriteRequestPath: (p) => p.replace(/^\/vendor/, '') }));

// Hochgeladene Bilder
app.use('/uploads/*', serveStatic({ root: config.uploadDir, rewriteRequestPath: (p) => p.replace(/^\/uploads/, '') }));

// Angemeldeten Nutzer für alle Seiten laden
app.use(loadUser);

app.route('/', authRoutes);
app.route('/', offerRoutes);
app.route('/', messageRoutes);
app.route('/', siteRoutes);
app.route('/', adminRoutes);
app.route('/', moderationRoutes);
// Als letztes: /benutzername passt auf fast jede Adresse (siehe users/routes.ts)
app.route('/', userRoutes);

app.notFound((c) => c.html(layout({ title: 'Nicht gefunden', user: c.get('user') ?? null, body: notFound() }), 404));

app.onError((error, c) => {
  // Absichtlich ausgelöste Fehler (z. B. 403 vom CSRF-Schutz) unverändert weitergeben
  if (error instanceof HTTPException) return error.getResponse();

  console.error(error);
  return c.text('Es ist ein Fehler aufgetreten. Bitte später erneut versuchen.', 500);
});
