// Frame of every HTML page: header, navigation, content.
//
// HTML is built with Hono's html`…` helper. Everything inside ${…} is
// escaped automatically: if someone enters <script> as a title, it shows up
// as text and does not run. Only raw(…) inserts text unescaped; we use it
// only for our own, fixed content.

import { asset } from './asset.ts';
import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { config } from '../config.ts';
import type { CurrentUser } from '../auth/sessions.ts';

type Content = HtmlEscapedString | Promise<HtmlEscapedString>;

export function layout(options: {
  title: string;
  user: CurrentUser | null;
  body: Content;
  head?: Content;
  // true = content fills the whole screen below the header (for the map)
  fullscreen?: boolean;
}) {
  const { title, user, body, head, fullscreen } = options;

  return html`<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · ${config.instanceName}</title>
  <link rel="stylesheet" href="${asset('style.css')}">
  <link rel="stylesheet" href="/instanz.css">
  ${head ?? ''}
</head>
<body class="${fullscreen ? 'fullscreen' : ''}">
  <header class="topbar">
    ${fullscreen
      ? ''
      : html`<!-- Mobile only: back to the previous page (public/menu.js), otherwise to the map -->
        <a class="back-link" href="/" aria-label="Zurück">←</a>`}
    <a class="brand" href="/">${config.instanceName}</a>
    <!-- Mobile only: opens and closes the navigation (public/menu.js) -->
    <button type="button" class="menu-toggle" aria-expanded="false" aria-controls="main-nav">
      Menü${user && user.unread > 0 ? html` <span class="badge">${user.unread}</span>` : ''}
    </button>
    <div class="menu" id="main-nav">
    <nav class="site-nav" aria-label="Seiten">
      <a href="/">Karte</a>
      <a href="/neuigkeiten">Neuigkeiten</a>
      <a href="/ueber">Über</a>
    </nav>
    <nav class="user-nav" aria-label="Konto">
      ${user
        ? html`
          <a href="/angebote/neu" class="button">Angebot einstellen</a>
          <a href="/nachrichten">Nachrichten${user.unread > 0 ? html` <span class="badge">${user.unread}</span>` : ''}</a>
          <a href="/uebersicht">Meine Seite</a>
          ${user.is_admin || user.is_moderator ? html`<a href="/moderation">Moderation</a>` : ''}
          ${user.is_admin ? html`<a href="/admin">Admin</a>` : ''}
          <form method="post" action="/abmelden" class="inline">
            <button type="submit" class="link">Abmelden (${user.display_name})</button>
          </form>`
        : html`
          <a href="/anmelden">Anmelden</a>
          <a href="/registrieren" class="button">Mitmachen</a>`}
    </nav>
    </div>
  </header>
  <main>
    ${body}
  </main>
  <script src="${asset('menu.js')}"></script>
</body>
</html>`;
}

// Error list above a form
export function errorList(errors: string[]) {
  if (errors.length === 0) return '';
  return html`<div class="errors" role="alert">
    <p>Bitte korrigieren:</p>
    <ul>${errors.map((error) => html`<li>${error}</li>`)}</ul>
  </div>`;
}

export function notFound() {
  return html`<h1>Nicht gefunden</h1>
    <p>Dieses Angebot gibt es nicht (mehr). <a href="/">Zur Karte</a></p>`;
}
