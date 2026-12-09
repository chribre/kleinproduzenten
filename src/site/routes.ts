// Feste Seiten der Instanz: Neuigkeiten und „Über“.
//
//   GET /neuigkeiten       Beiträge der Instanzleitung als Kacheln (geschrieben unter /admin)
//   GET /neuigkeiten/:id   ein Beitrag als Artikelseite (Markdown)
//   GET /ueber         Was ist diese Seite? Mit Hausregeln und Impressum
//   GET /instanz.css   eigenes CSS der Instanz (im Adminpanel einstellbar)
//
// Hausregeln und Impressum pflegen Admins im Adminpanel (/admin).
// Mit der Föderation (Meilenstein 3) kann man die Neuigkeiten
// dann auch von Mastodon aus abonnieren.

import { Hono } from 'hono';
import { html } from 'hono/html';
import { config } from '../config.ts';
import { layout, notFound } from '../views/layout.ts';
import { newsArticle, newsList } from '../views/news.ts';
import { getNews, getSettings, listNews } from '../admin/repository.ts';

export const siteRoutes = new Hono();

// Eigenes CSS aus dem Adminpanel. Jede Seite lädt es nach style.css,
// so überschreibt es die normale Gestaltung. "no-cache": Der Browser fragt
// jedes Mal nach, damit Änderungen sofort sichtbar sind.
siteRoutes.get('/instanz.css', async (c) => {
  const settings = await getSettings();
  c.header('Content-Type', 'text/css; charset=utf-8');
  c.header('Cache-Control', 'no-cache');
  return c.body(settings.custom_css);
});

siteRoutes.get('/neuigkeiten', async (c) => {
  const user = c.get('user');
  return c.html(layout({ title: 'Neuigkeiten', user, body: newsList(await listNews(), user?.is_admin ?? false) }));
});

// Ein einzelner Beitrag als Artikelseite
siteRoutes.get('/neuigkeiten/:id{[0-9]+}', async (c) => {
  const user = c.get('user');
  const news = await getNews(Number(c.req.param('id')));
  if (!news) return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  return c.html(layout({ title: news.title, user, body: newsArticle(news, user?.is_admin ?? false) }));
});

siteRoutes.get('/ueber', async (c) => {
  const settings = await getSettings();
  // Hinweis für leere Felder: nur Admins können sie ausfüllen
  const missing = (what: string) => html`<p class="meta">${what} wurde noch nicht eingetragen. Admins pflegen das unter „Admin“ → „Einstellungen“.</p>`;

  const body = html`
    <h1>Über ${config.instanceName}</h1>
    <p>Hier bieten Menschen aus der Region an, was sie selbst anbauen oder verarbeiten:
      Ernteüberschüsse, Eingemachtes, Eier, Honig und mehr. Die Karte zeigt, was es gerade wo gibt.
      Kontakt und Abholung laufen direkt zwischen Anbietenden und Interessierten.</p>
    <p>Orte werden öffentlich nur ungefähr gezeigt (Umkreis von etwa 400 m), außer jemand gibt den genauen Ort frei.</p>

    <h2 id="hausregeln">Hausregeln</h2>
    ${settings.house_rules.trim() ? html`<p class="description">${settings.house_rules}</p>` : missing('Die Hausregeln')}

    <h2>Software</h2>
    <p>Diese Seite läuft mit „Kleinproduzenten“, freier Software unter der Lizenz AGPL-3.0.
      Jede Gruppe oder Gemeinde kann eine eigene Instanz betreiben.</p>
    <p>Die Kategorie-Symbole stammen von <a href="https://openmoji.org/">OpenMoji</a>,
      dem freien Emoji-Projekt der HfG Schwäbisch Gmünd, unter der Lizenz
      <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>

    <h2 id="impressum">Impressum</h2>
    ${settings.imprint.trim() ? html`<p class="description">${settings.imprint}</p>` : missing('Das Impressum')}`;
  return c.html(layout({ title: 'Über', user: c.get('user'), body }));
});
