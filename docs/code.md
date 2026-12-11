# Aufbau des Codes

Jede Datei hat eine Aufgabe und beschreibt sie oben in einem Kommentar (auf Englisch). Die Seiten entstehen als HTML auf dem Server; im Browser laufen nur kleine Skripte für Karte und Formulare.

**Technik:** TypeScript (direkt ausgeführt mit `tsx`), [Hono](https://hono.dev) als Webserver, PostgreSQL mit PostGIS, SQL direkt mit [postgres](https://github.com/porsager/postgres), Karte mit [MapLibre](https://maplibre.org), Markdown mit `marked` und `sanitize-html`.

```
src/
  server.ts        Start: Migrationen, Zustell-Schleife, Webserver
  app.ts           Setzt alles zusammen: Sicherheit, Dateien, Routen
  config.ts        Einstellungen aus .env
  db.ts            Datenbankverbindung
  migrate.ts       Führt migrations/*.sql aus
  uploads.ts       Bilder prüfen und speichern
  mail.ts          Mails verschicken (nur wenn SMTP eingestellt ist)
  seed.ts          Testdaten

  auth/            Passwörter, Sitzungen, Registrieren/Anmelden, Links per Mail, Zwei-Faktor
  users/           Profil, Folgen, reservierte Namen, Anbieter- und Angebotsseite, „Meine Seite“
  offers/          Kategorien, Ort vergröbern, Formularprüfung, Datenbank, Formatierung, Suche, Routen und Karten-API
  messages/        Gespräche und Nachrichten
  badges/          Auszeichnungen
  groups/          Gruppen, Gesuche, wer welches Angebot sehen darf
  products/        Produktliste mit Saison, Produkt im Titel erkennen
  news/            Markdown für Neuigkeiten
  site/            Neuigkeiten, Über, /instanz.css, Ortssuche (Photon)
  admin/           Instanz-Einstellungen, Meldungen, Standardtexte (texts.ts)
  moderation/      Moderationsseite, Warnungen
  federation/      ActivityPub, siehe foederation.md
  views/           HTML der Seiten

migrations/        Datenbankschema: 001_schema.sql, danach eine Datei pro Änderung
public/            CSS, Browser-Skripte (map.js = Startseite), Symbole, Beispielbilder
texte/             Standardtexte (Über, Hausregeln), im Adminpanel ersetzbar
test/              Automatische Tests
```

**Beispiel: Jemand stellt ein Angebot ein**

1. Das Formular geht an `POST /angebote/neu` (`src/offers/routes.ts`).
2. `parseOfferForm` (`validation.ts`) prüft die Felder.
3. `createOffer` (`repository.ts`) speichert es; `coarsen` (`location.ts`) berechnet den ungefähren Ort.
4. `publishOffer` (`federation/outbox.ts`) legt Aktivitäten für Folgende auf anderen Servern in die Warteschlange.
5. Die Karte (`public/map.js`) holt `GET /api/angebote` mit dem sichtbaren Ausschnitt.

**Gestaltung**

Alles Aussehen steht in `public/style.css`. Farben, Ecken und der Schatten von Aufklappfenstern sind oben unter `:root` als Variablen gesammelt; „Eigenes CSS“ im Admin kann jede davon überschreiben. Die dunkle Ansicht setzt dieselben Variablen unter `:root[data-theme="dark"]` neu; `public/theme.js` wählt hell oder dunkel nach Systemeinstellung oder Umschalter in der Kopfzeile, die Karte nimmt dann `MAP_STYLE_DARK_URL`. Im HTML steht nur, was pro Element berechnet wird: die Farbe der Kategorie (`style="--color:…"` bzw. `background:…`) und die Position der Heute-Markierung im Saisonbalken. Dasselbe gilt für die Browser-Skripte (Ziehen der Liste am Handy, Einblenden des Namens auf der Anbieterseite).
