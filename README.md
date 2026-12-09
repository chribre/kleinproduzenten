# Kleinproduzenten

Kartenbasierte Kleinanzeigen für Lebensmittel: Ernteüberschüsse, Eingemachtes, Eier, Brot und mehr. Gemeinden und Gruppen betreiben ihre eigene Instanz. Später verbinden sich die Instanzen über ActivityPub, wie bei Mastodon.

Stand: **Meilenstein 2 (Zugang und Moderation)**. Eine einzelne Instanz funktioniert: Konto anlegen, Angebote einstellen, auf der Karte finden, Nachrichten, Folgen, dazu Adminpanel mit Hausregeln, Registrierungsmodus, Meldungen und Neuigkeiten. Föderation kommt in Meilenstein 3.

## Was es schon kann

- Konto anlegen, anmelden, abmelden. Das erste Konto wird Admin.
- Angebote mit Titel, Kategorie, Beschreibung, Menge, Preis (VB, fest oder zu verschenken), Abholort und Abholzeiten.
- Laufzeit beim Erstellen wählen (Vorschlag passend zur Kategorie). Auf Wunsch erscheint kurz vor Ablauf die Frage, ob verlängert werden soll.
- **Suche** durchsucht alle Angebote (nicht nur den Ausschnitt): Titel, Beschreibung, Anbietername und Kategorie, tolerant bei Umlauten („kase“ findet „Käse“). Passende Anbieter stehen über den Treffern, die Karte richtet sich auf die Treffer aus.
- Runde Kategorie-Knöpfe neben der Liste (auf dem Handy als Reihe unter der Suche): nur Kategorien, die es im Kartenausschnitt gibt. Ein Klick filtert. Symbole von [OpenMoji](https://openmoji.org/) (CC BY-SA 4.0), selbst ausgeliefert.
- Karte über den ganzen Bildschirm, Angebote farbig nach Kategorie, zusammengefasst beim Herauszoomen. Sind nur wenige Orte im Bild (ab Zoomstufe 11), stehen Titel und Preis direkt unter dem Punkt; ab Zoomstufe 14 eine kleine Liste mit Bildern.
- Seitenleiste (auf großen Bildschirmen schwebend über der Karte, Reiter rechts daneben) mit drei Ansichten: alle Angebote im Kartenausschnitt (mit Filtern), alle Angebote eines Anbieters (Klick auf „von …“), Gruppe (Schaltfläche vorbereitet, Gruppen kommen später).
- Klick auf ein Angebot (in der Liste oder auf der Karte) klappt die Details in der Seitenleiste auf: Anbieter, Menge, Abholzeit, Ort, Beschreibung.
- Jede anbietende Person hat eine eigene Seite unter `/benutzername` mit Bild, Beschreibung, Verfügbarkeitszeiten, ungefährem Ort und allen Angeboten. Die Angebote liegen darunter, z. B. `/gartenhof/11`. Bearbeiten über „Meine Seite“ → „Profil bearbeiten“.
- **Nachrichten:** Auf jeder Angebotsseite gibt es „Anfragen“. Daraus entsteht ein Gespräch pro Angebot und anfragender Person, zu finden unter „Nachrichten“ (mit Zahl der ungelesenen). Vorerst nur innerhalb der Instanz; mit der Föderation werden Nachrichten als Direktnachrichten verschickt, die auch Mastodon versteht.
- Angebote, Profile und Galerien können Fotos haben. Ohne Foto erscheint ein Platzhalter in der Farbe der Kategorie.
- **Datenschutz:** Öffentlich gezeigt wird nur ein ungefährer Ort (Raster von etwa 400 m). Den genauen Ort sieht nur, wer das Angebot erstellt hat. Hofläden können den genauen Ort freigeben.
- „Meine Angebote“: verlängern, als vergeben markieren, bearbeiten, löschen. Abgelaufene oder vergebene Angebote mit einem Klick erneut einstellen.
- **Auszeichnungen** wie „Öko-zertifiziert“, „Bioland“ oder „Natur im Garten“: Admins legen die Liste fest, auf Wunsch mit Logo des Gütesiegels, Anbietende wählen sie für ihr Profil oder einzelne Angebote aus (Selbstauskunft). Sichtbar als kleine Abzeichen auf Anbieterseite, Angebot, Kachel und Karte. Auf der Karte findet die Suche sie (z. B. „bioland“); außerdem können Admins Auszeichnungen einer Filtergruppe zuordnen (z. B. „Bioland“ und „Öko-zertifiziert“ als „Bio“), die dann im Kartenfilter erscheint. Anbietende können außerdem ihre eigene Webseite im Profil angeben.
- **Dauerangebote** (z. B. eigene Apfelbäume, Ziegenkäse): laufen nicht fest ab, optional mit Saison (z. B. August bis Oktober). „Meine Seite“ fragt etwa alle zwei Monate dezent „Gibt es das noch?“. Ohne Antwort wird das Angebot nach drei Monaten ausgeblendet, nicht gelöscht, und ist mit einem Klick zurück.
- **Rollen:** normale Konten (Kontoart „privat“ oder „gewerblich“, im Profil wählbar), **Moderation** und **Admin**. Die Moderationsrolle vergibt ein Admin; am besten mehrere Personen.
- **Moderation** unter `/moderation` (für Moderierende und Admins, Link „Moderation“ im Menü):
  - Meldungen: Angemeldete melden Angebote über „🏳 Angebot melden“ oben rechts auf der Angebotsseite. Die Moderation blendet Angebote aus, sperrt Konten oder warnt.
  - Anträge auf ein Konto freigeben oder ablehnen; Konten sperren und entsperren.
  - Auszeichnungen prüfen: Geprüfte bekommen ein ✓ („Von der Moderation geprüft“), sonst gelten sie als Selbstauskunft.
  - Warnungen mit Grund (falsches Produkt, unangemessene Kommunikation oder Inhalte, Sonstiges). Die Person sieht sie auf „Meine Seite“, bis sie „Verstanden“ drückt; die Moderation sieht den Verlauf.
- **Instanz-Einstellungen** unter `/admin` (nur für Admins, Link „Admin“ im Menü), deutlich als sensibler Bereich markiert:
  - Rollen: Moderation vergeben und entziehen.
  - Registrierungsmodus: offen, auf Antrag (Moderation gibt frei), nur mit Einladungslink, geschlossen.
  - Hausregeln (stehen auf „Über“ und müssen bei der Registrierung bestätigt werden), Ausschlussliste (Begriffe, die in Angeboten nicht vorkommen dürfen), Impressum (steht auf „Über“) und eigenes CSS, um das Aussehen der Instanz anzupassen (z. B. `:root { --green: #6a1b9a; }` für eine andere Hauptfarbe; wird als `/instanz.css` nach dem normalen Stylesheet geladen).
  - Auszeichnungen anlegen, Einladungslinks erzeugen.
  - Neuigkeiten schreiben und bearbeiten: Markdown, Bilder per „Bild einfügen …“. Unter „Neuigkeiten“ erscheinen sie als Kacheln, jeder Beitrag hat eine eigene Artikelseite. Bilder nur vom eigenen Server.

## Noch nicht drin

Was als Nächstes kommt (Meilenstein 3: Föderation) und was bewusst verschoben wurde, steht in [ROADMAP.md](ROADMAP.md).

## Ausprobieren auf dem eigenen Rechner

Du brauchst [Docker](https://docs.docker.com/get-docker/).

```sh
cp .env.example .env        # Einstellungen anlegen, dann .env öffnen und anpassen
docker compose up -d        # App, Datenbank und Webserver starten
```

Danach läuft die Instanz unter https://localhost (der Browser warnt beim ersten Mal vor dem Zertifikat, das ist lokal normal).

Für einen echten Server: In `.env` `DOMAIN` und `PUBLIC_URL` auf deine Domain setzen (z. B. `ernte.dorf-a.de` und `https://ernte.dorf-a.de`) und ein eigenes `POSTGRES_PASSWORD` wählen. Caddy holt das HTTPS-Zertifikat automatisch. Ein kleiner Server mit 2 GB RAM reicht für 50 bis 100 Nutzende.

## Testdaten

Für Tests gibt es ein Skript, das 10 private Anbietende und 2 Gemüsebetriebe (z. B. „Gartenbaubetrieb Hohenwankel“ mit Bioland-Siegel, Webseite und Versand) in der Mecklenburgischen Seenplatte mit zusammen knapp 60 Angeboten anlegt (alle Kategorien, vor allem Obst und Gemüse), Auszeichnungen mit Beispiel-Logos, dazu Beispiel-Hausregeln, eine Neuigkeit, eine Meldung und einen offenen Antrag. Passwort aller Testkonten: `testpasswort123`, Instanz-Einstellungen mit `admin@test.invalid`, Moderation mit `moderation@test.invalid`.

```sh
docker compose exec app npx tsx src/seed.ts     # mit Docker
npm run seed                                    # ohne Docker
```

Alle Testkonten melden sich mit `<benutzername>@test.invalid` und dem Passwort `testpasswort123` an, z. B. `gartenhof_lindner@test.invalid`. Ein erneuter Aufruf ersetzt die alten Testdaten; echte Konten bleiben unberührt. Damit die Karte gleich über der Seenplatte startet, in `.env` `MAP_CENTER=53.5,12.95,9` setzen.

## Entwickeln ohne Docker

Du brauchst Node.js 22 und PostgreSQL mit PostGIS.

```sh
npm install
cp .env.example .env        # DATABASE_URL auf deine Datenbank setzen
npm run dev                 # startet den Server, bei Änderungen automatisch neu
npm test                    # Tests (Ablauftest nur mit TEST_DATABASE_URL, siehe test/app.test.ts)
npm run typecheck           # prüft die Typen
```

## Wie der Code aufgebaut ist

Jede Datei hat eine Aufgabe und erklärt oben in einem Kommentar, was sie tut. Ein guter Lesepfad:

```
src/
  server.ts              Startpunkt: Migrationen ausführen, Server starten
  app.ts                 Setzt alles zusammen: Sicherheit, Dateien, Seiten
  config.ts              Einstellungen aus .env
  db.ts                  Verbindung zur Datenbank
  migrate.ts             Führt die SQL-Dateien in migrations/ aus
  uploads.ts             Bilder prüfen (nur JPEG/PNG/WebP, max. 5 MB) und speichern

  auth/
    passwords.ts         Passwörter sicher speichern (Hash) und prüfen
    sessions.ts          Wer ist angemeldet? (Cookie + Tabelle sessions)
    routes.ts            Seiten: Registrieren, Anmelden, Abmelden

  users/
    profile.ts           Anbieterprofil lesen, prüfen, speichern
    follows.ts           Anbietern folgen (später ActivityPub "Follow")
    reserved.ts          Benutzernamen, die nicht vergeben werden (z. B. "anmelden")
    routes.ts            Seiten: Übersicht („Meine Seite“), Anbieterseite, Angebotsseite, Folgen

  messages/
    repository.ts        Gespräche und Nachrichten in der Datenbank
    routes.ts            Seiten: Anfragen, Nachricht von der Anbieterseite, Postfach, Gespräch

  offers/
    categories.ts        Liste der Kategorien mit Farbe und üblicher Laufzeit
    location.ts          Ort vergröbern (Datenschutz)
    validation.ts        Formular prüfen und Fehlermeldungen sammeln
    repository.ts        Alle Datenbankabfragen für Angebote
    format.ts            Preis, Menge, Restlaufzeit lesbar machen
    search.ts            Suche: Umlaute vereinheitlichen, Kategorienamen finden
    routes.ts            Seiten und Karten-Schnittstelle für Angebote

  site/
    routes.ts            Feste Seiten: Neuigkeiten, Über (mit Hausregeln und Impressum), /instanz.css

  news/
    markdown.ts          Markdown sicher in HTML umwandeln (marked + sanitize-html)

  badges/
    repository.ts        Auszeichnungen (z. B. Öko-zertifiziert) lesen und speichern

  admin/
    repository.ts        Einstellungen, Einladungen, Meldungen, Konten, Neuigkeiten in der Datenbank
    routes.ts            Adminpanel (/admin) und „Melden“ (/melden)

  views/
    layout.ts            Gerüst jeder Seite (Kopfzeile, Navigation)
    offers.ts            HTML für Karte, Angebot, Formular, Meine Angebote
    profile.ts           HTML für Anbieterseite und Profilformular
    dashboard.ts         HTML für die Übersicht („Meine Seite“)
    messages.ts          HTML für Postfach, Gespräch und Anfrage-Formular
    admin.ts             HTML für das Adminpanel
    report.ts            Eingeklapptes Formular „… melden“
    badges.ts            Auszeichnungen als Abzeichen und als Häkchen im Formular
    news.ts              HTML für Neuigkeiten: Kacheln, Artikel, Schreibformular

migrations/              Datenbank-Tabellen (001_grundgeruest.sql bis 014_moderation.sql)
public/                  CSS, Platzhalterbild und die Karten-Skripte für den Browser
                         (beispiele/ enthält die Galeriebilder der Testdaten und unter siegel/ Beispiel-Logos fremder Marken, siehe HINWEIS.md;
                          kategorien/ die Kategorie-Symbole von OpenMoji, CC BY-SA 4.0)
data/uploads/            Hochgeladene Bilder (wird angelegt, nicht im Git; bei Docker als Volume)
                         (map.js ist die Startseite mit Seitenleiste)
test/                    Automatische Tests
```

**Was passiert, wenn jemand ein Angebot einstellt?**

1. Der Browser schickt das Formular an `POST /angebote/neu` (`src/offers/routes.ts`).
2. `parseOfferForm` in `validation.ts` prüft alle Felder. Bei Fehlern wird das Formular mit Hinweisen erneut gezeigt.
3. `createOffer` in `repository.ts` speichert das Angebot. Dabei berechnet `coarsen` in `location.ts` den ungefähren Ort.
4. Die Karte auf der Startseite (`public/map.js`) fragt `GET /api/angebote` nach allen Angeboten im sichtbaren Ausschnitt und bekommt nur die ungefähren Orte.

**Technik:** TypeScript, [Hono](https://hono.dev) als Webserver, PostgreSQL mit PostGIS, SQL direkt mit der Bibliothek [postgres](https://github.com/porsager/postgres), Karte mit [MapLibre](https://maplibre.org) und Kacheln von [OpenFreeMap](https://openfreemap.org). Die HTML-Seiten entstehen auf dem Server; im Browser laufen nur die Karten-Skripte. Das ist einfacher zu verstehen als eine eigene Frontend-App und reicht für den Anfang.

## Lizenz

AGPL-3.0-or-later. Wer eine geänderte Version als Dienst betreibt, muss den Quellcode zugänglich machen.
