# Verwendete freie Software und Daten

Kleinproduzenten baut auf der Arbeit vieler freier Projekte auf. Danke!
Die gleiche Liste steht für Besuchende auf der Seite „Über“ (`src/site/routes.ts`).

## Bibliotheken (package.json)

| Name | Wofür | Lizenz |
| --- | --- | --- |
| [Hono](https://hono.dev/) und [@hono/node-server](https://github.com/honojs/node-server) | Webserver, HTML-Vorlagen | MIT |
| [MapLibre GL JS](https://maplibre.org/) | Karte im Browser (wird lokal unter `/vendor` ausgeliefert) | BSD-3-Clause |
| [postgres](https://github.com/porsager/postgres) (Postgres.js) | Datenbankzugriff | Unlicense |
| [marked](https://marked.js.org/) | Markdown in Neuigkeiten | MIT |
| [sanitize-html](https://github.com/apostrophecms/sanitize-html) | Entfernt gefährliches HTML; nutzt u. a. [htmlparser2](https://github.com/fb55/htmlparser2) und [PostCSS](https://postcss.org/) (beide MIT) | MIT |
| [Nodemailer](https://nodemailer.com/) | E-Mails (Bestätigung, Passwort vergessen) | MIT-0 |
| [uqr](https://github.com/unjs/uqr) | QR-Code für die Zwei-Faktor-Anmeldung | MIT |
| [tsx](https://tsx.is/) mit [esbuild](https://esbuild.github.io/) | Startet den TypeScript-Code | MIT |
| [TypeScript](https://www.typescriptlang.org/) | Typprüfung (nur Entwicklung) | Apache-2.0 |

Leaflet wird nicht verwendet.

## Programme im Betrieb (Docker)

| Name | Wofür | Lizenz |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | Laufzeitumgebung | MIT |
| [PostgreSQL](https://www.postgresql.org/) mit [PostGIS](https://postgis.net/) | Datenbank | PostgreSQL License, GPL-2.0 |
| [Caddy](https://caddyserver.com/) | HTTPS und Zertifikate | Apache-2.0 |

## Daten und Symbole

| Name | Wofür | Lizenz |
| --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Kartendaten | ODbL |
| [OpenMapTiles](https://openmaptiles.org/) | Aufbau der Kartenkacheln | BSD-3-Clause / CC BY 4.0 |
| [OpenFreeMap](https://openfreemap.org/) | Liefert Kacheln und Kartenstil | MIT (Code), Daten wie oben |
| [Photon](https://photon.komoot.io/) | Ortssuche (über den eigenen Server, `PHOTON_URL`) | Apache-2.0 (Code), Daten wie oben |
| [OpenMoji](https://openmoji.org/) | Alle Symbole | CC BY-SA 4.0 |

Die Logos in `public/beispiele/siegel/` gehören Dritten und dienen nur den Testdaten (siehe `HINWEIS.md` dort).
