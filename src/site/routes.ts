// Feste Seiten der Instanz: Neuigkeiten und „Über“.
//
//   GET /neuigkeiten   Neuigkeiten der Instanzleitung (vorerst Platzhalter)
//   GET /ueber         Was ist diese Seite? (vorerst Platzhalter)
//
// Geplant für Meilenstein 2: Admins schreiben Neuigkeiten und die Hausregeln
// im Adminpanel. Mit der Föderation (Meilenstein 3) kann man die Neuigkeiten
// dann auch von Mastodon aus abonnieren.

import { Hono } from 'hono';
import { html } from 'hono/html';
import { config } from '../config.ts';
import { layout } from '../views/layout.ts';

export const siteRoutes = new Hono();

siteRoutes.get('/neuigkeiten', (c) => {
  const body = html`
    <h1>Neuigkeiten</h1>
    <p>Hier veröffentlicht die Instanzleitung bald Neuigkeiten, zum Beispiel zu Treffen,
      Saisonbeginn oder Änderungen an den Hausregeln.</p>
    <p class="meta">Noch keine Beiträge.</p>`;
  return c.html(layout({ title: 'Neuigkeiten', user: c.get('user'), body }));
});

siteRoutes.get('/ueber', (c) => {
  const body = html`
    <h1>Über ${config.instanceName}</h1>
    <p>Hier bieten Menschen aus der Region an, was sie selbst anbauen oder verarbeiten:
      Ernteüberschüsse, Eingemachtes, Eier, Honig und mehr. Die Karte zeigt, was es gerade wo gibt.
      Kontakt und Abholung laufen direkt zwischen Anbietenden und Interessierten.</p>
    <p>Orte werden öffentlich nur ungefähr gezeigt (Umkreis von etwa 400 m), außer jemand gibt den genauen Ort frei.</p>
    <h2>Hausregeln</h2>
    <p class="meta">Die Hausregeln dieser Instanz folgen hier.</p>
    <h2>Software</h2>
    <p>Diese Seite läuft mit „Kleinproduzenten“, freier Software unter der Lizenz AGPL-3.0.
      Jede Gruppe oder Gemeinde kann eine eigene Instanz betreiben.</p>`;
  return c.html(layout({ title: 'Über', user: c.get('user'), body }));
});
