// Fixed pages of the instance: news and "Über" (about).
//
//   GET /neuigkeiten       news posts as tiles (written under /admin)
//   GET /neuigkeiten/:id   one post as an article (Markdown)
//   GET /ueber             about this instance, with house rules and imprint
//   GET /instanz.css       custom CSS of the instance (instance settings)
//   GET /logo/:size        logo of the instance in one size (instance settings)
//   GET /manifest.webmanifest   makes the site installable as an app
//
// Admins maintain the introduction, house rules and imprint in the instance
// settings (/admin). The rest of /ueber describes the software and stays fixed.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { html } from 'hono/html';
import { config } from '../config.ts';
import { layout, notFound } from '../views/layout.ts';
import { newsArticle, newsList } from '../views/news.ts';
import { getLogoPath, getNews, getSettings, listNews } from '../admin/repository.ts';
import { listBadges } from '../badges/repository.ts';
import { LOGO_SIZES, logoUrl, uploadUrl, type LogoSize } from '../uploads.ts';

// Free software this site is built on, shown on /ueber. Keep in sync with docs/bibliotheken.md.
// [name, link, license, what it is used for]
const credits = [
  ['Hono', 'https://hono.dev/', 'MIT', 'Webserver'],
  ['MapLibre GL JS', 'https://maplibre.org/', 'BSD-3-Clause', 'Karte'],
  ['Postgres.js', 'https://github.com/porsager/postgres', 'Unlicense', 'Datenbankzugriff'],
  ['marked', 'https://marked.js.org/', 'MIT', 'Markdown in Neuigkeiten'],
  ['sanitize-html', 'https://github.com/apostrophecms/sanitize-html', 'MIT', 'sicheres HTML'],
  ['Nodemailer', 'https://nodemailer.com/', 'MIT-0', 'E-Mails'],
  ['uqr', 'https://github.com/unjs/uqr', 'MIT', 'QR-Codes'],
  ['tsx', 'https://tsx.is/', 'MIT', 'startet den Code'],
  ['Node.js', 'https://nodejs.org/', 'MIT', 'Laufzeitumgebung'],
  ['PostgreSQL', 'https://www.postgresql.org/', 'PostgreSQL License', 'Datenbank'],
  ['PostGIS', 'https://postgis.net/', 'GPL-2.0', 'Ortsdaten in der Datenbank'],
  ['Caddy', 'https://caddyserver.com/', 'Apache-2.0', 'HTTPS'],
];

export const siteRoutes = new Hono();

// Custom CSS from the instance settings. Every page loads it after style.css,
// so it overrides the default design. "no-cache": the browser asks every
// time, so changes show up immediately.
siteRoutes.get('/instanz.css', async (c) => {
  const settings = await getSettings();
  c.header('Content-Type', 'text/css; charset=utf-8');
  c.header('Cache-Control', 'no-cache');
  return c.body(settings.custom_css);
});

// Logo of the instance. Served here instead of under /uploads, so that
// private instances show it on the login page too. Pages link it with its
// name appended (logoUrl), so the browser may keep it for a year.
siteRoutes.get('/logo/:size', async (c) => {
  const name = await getLogoPath();
  const size = c.req.param('size') as LogoSize;
  if (!name || !LOGO_SIZES.includes(size)) return c.notFound();
  const bytes = await readFile(join(config.uploadDir, `${name}-${size}.png`));
  c.header('Content-Type', 'image/png');
  c.header('Cache-Control', 'public, max-age=31536000');
  return c.body(bytes);
});

// Web app manifest: lets phones and computers install this site like an app
// ("Zum Startbildschirm hinzufügen"). It then opens in its own window without
// the browser's address bar. The icons come from the logo; without a logo
// the browser makes an icon itself.
siteRoutes.get('/manifest.webmanifest', async (c) => {
  const logo = await getLogoPath();
  const icons = logo
    ? (['192', '512'] as const).map((size) => ({ src: logoUrl(logo, size), sizes: `${size}x${size}`, type: 'image/png' }))
    : [];
  c.header('Content-Type', 'application/manifest+json');
  c.header('Cache-Control', 'no-cache');
  return c.body(JSON.stringify({
    name: config.instanceName,
    short_name: config.instanceName,
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#33691e', // --green in public/style.css
    icons,
  }));
});

siteRoutes.get('/neuigkeiten', async (c) => {
  const user = c.get('user');
  return c.html(layout({ title: 'Neuigkeiten', user, body: newsList(await listNews(), user?.is_admin ?? false) }));
});

// A single post as an article page
siteRoutes.get('/neuigkeiten/:id{[0-9]+}', async (c) => {
  const user = c.get('user');
  const news = await getNews(Number(c.req.param('id')));
  if (!news) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  return c.html(layout({ title: news.title, user, body: newsArticle(news, user?.is_admin ?? false) }));
});

siteRoutes.get('/ueber', async (c) => {
  const settings = await getSettings();
  const badges = await listBadges();
  // Note for an empty imprint: only admins can fill it in
  const missing = (what: string) => html`<p class="meta">${what} wurde noch nicht eingetragen. Admins pflegen das unter „Admin“ → „Einstellungen“.</p>`;

  const body = html`
    <h1>Über ${config.instanceName}</h1>
    <p class="description">${settings.about_text}</p>
    <p>Orte werden öffentlich nur ungefähr gezeigt (Umkreis von etwa 400 m), außer jemand gibt den genauen Ort frei.</p>

    <h2 id="hausregeln">Hausregeln</h2>
    <p class="description">${settings.house_rules}</p>

    <h2 id="foederation">Föderale Adresse</h2>
    <p>Jedes Konto hat eine Adresse wie <strong>@name@${new URL(config.publicUrl).host}</strong>: vorne der Name, hinten diese Instanz.
      Viele Instanzen von „Kleinproduzenten“ sind miteinander verbunden (Föderation, über das Protokoll ActivityPub wie bei Mastodon).
      Mit der Adresse findet man Anbietende auch von anderen Instanzen aus, kann ihnen folgen und schreiben.
      Sie lässt sich nach der Registrierung nicht mehr ändern, weil andere Instanzen sie gespeichert haben.</p>
    ${settings.is_private ? html`<p>Diese Instanz ist privat und nicht mit anderen verbunden. Die Adresse gilt hier nur innerhalb der Instanz.</p>` : ''}
${badges.length > 0
  ? html`
    <h2 id="auszeichnungen">Auszeichnungen</h2>
    <p>Anbietende wählen ihre Auszeichnungen selbst aus. Ein ✓ bedeutet: Die Moderation hat sie geprüft.
      Falsche Angaben können gemeldet werden.</p>
    <dl class="badge-explanations">${badges.map(
      (b) => html`<div id="auszeichnung-${b.id}">
        <dt>${b.image_path ? html`<img src="${uploadUrl(b.image_path)}" alt="">` : ''}${b.name}</dt>
        <dd>${b.description}${b.url
          ? html` <a href="${b.url}" target="_blank" rel="noopener nofollow">Offizielle Seite</a>`
          : ''}</dd>
      </div>`,
    )}</dl>`
  : ''}

    <h2>Software</h2>
    <p>Diese Seite läuft mit „Kleinproduzenten“, freier Software unter der Lizenz AGPL-3.0.
      Jede Gruppe oder Gemeinde kann eine eigene Instanz betreiben.</p>
    <p>Alle Symbole (Kategorien, Melde-Flagge, Herz) stammen von <a href="https://openmoji.org/">OpenMoji</a>,
      dem freien Emoji-Projekt der HfG Schwäbisch Gmünd, unter der Lizenz
      <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>
    <p>Kartendaten: <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (ODbL),
      Kacheln nach <a href="https://openmaptiles.org/">OpenMapTiles</a>, ausgeliefert von
      <a href="https://openfreemap.org/">OpenFreeMap</a>.
      ${config.photonUrl ? html`Ortssuche: <a href="https://photon.komoot.io/">Photon</a>, über diesen Server angefragt.` : ''}</p>
    <p>Außerdem baut die Seite auf diesen freien Projekten auf. Danke!</p>
    <ul>${credits.map(([name, url, license, use]) => html`
      <li><a href="${url}">${name}</a> (${license}): ${use}</li>`)}
    </ul>

    <h2 id="impressum">Impressum</h2>
    ${settings.imprint.trim() ? html`<p class="description">${settings.imprint}</p>` : missing('Das Impressum')}`;
  return c.html(layout({ title: 'Über', user: c.get('user'), body }));
});
