// Feste Seiten der Instanz: Neuigkeiten und „Über“.
//
//   GET /neuigkeiten   Beiträge der Instanzleitung (geschrieben unter /admin)
//   GET /ueber         Was ist diese Seite? Mit Hausregeln und Impressum
//
// Hausregeln und Impressum pflegen Admins im Adminpanel (/admin).
// Mit der Föderation (Meilenstein 3) kann man die Neuigkeiten
// dann auch von Mastodon aus abonnieren.

import { Hono } from 'hono';
import { html } from 'hono/html';
import { config } from '../config.ts';
import { layout } from '../views/layout.ts';
import { formatDate } from '../offers/format.ts';
import { getSettings, listNews } from '../admin/repository.ts';

export const siteRoutes = new Hono();

siteRoutes.get('/neuigkeiten', async (c) => {
  const news = await listNews();
  const body = html`
    <h1>Neuigkeiten</h1>
    ${news.length === 0
      ? html`<p class="meta">Noch keine Beiträge.</p>`
      : news.map(
          (n) => html`
            <article class="news-item">
              <h2>${n.title}</h2>
              <p class="meta">${formatDate(n.created_at)}${n.author_name ? html` · ${n.author_name}` : ''}</p>
              <p class="description">${n.body}</p>
            </article>`,
        )}`;
  return c.html(layout({ title: 'Neuigkeiten', user: c.get('user'), body }));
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

    <h2 id="impressum">Impressum</h2>
    ${settings.imprint.trim() ? html`<p class="description">${settings.imprint}</p>` : missing('Das Impressum')}`;
  return c.html(layout({ title: 'Über', user: c.get('user'), body }));
});
