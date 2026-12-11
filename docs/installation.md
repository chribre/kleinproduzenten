# Installation und Entwicklung

## Server

Voraussetzungen: ein Server mit [Docker](https://docs.docker.com/engine/install/) samt Compose-Plugin (2 GB RAM reichen für 50 bis 100 Nutzende), eine Domain, deren DNS-Eintrag auf den Server zeigt, offene Ports 80 und 443.

Als normaler Nutzer, nicht als root und ohne `sudo`:

```sh
git clone <repository> kleinproduzenten && cd kleinproduzenten
./install.sh
```

Das Skript fragt Domain, Namen, Kartenmitte und freiwillig ein Mailpostfach, schreibt `.env` mit einem zufälligen Datenbank-Passwort und startet App, Datenbank und Caddy. Darf der Nutzer Docker nicht direkt benutzen, fragt es nach dem `sudo`-Passwort. Caddy holt das HTTPS-Zertifikat selbst. Danach sofort das erste Konto anlegen: es wird Admin.

Alle Einstellungen stehen in `.env` (erklärt in [.env.example](../.env.example)). Nach einer Änderung `./install.sh` erneut ausführen.

## Aktualisieren

```sh
git pull && ./install.sh
```

Das Skript fragt dann nichts mehr, baut die App neu und startet sie; Migrationen laufen beim Start.

## Docker-Befehle

Die Befehle unten brauchen je nach Server `sudo` davor. Ohne geht es, wenn der Nutzer einmal mit `sudo usermod -aG docker $USER` in die Gruppe `docker` kommt und sich neu anmeldet (das gibt ihm volle Rechte über Docker).

- Logs: `docker compose logs -f app`
- Anhalten: `docker compose stop`, wieder starten: `./install.sh`

## Daten und Sicherung

Datenbank, Bilder und Zertifikate liegen nicht im Projektordner, sondern in den Docker-Volumes `kleinproduzenten_db`, `kleinproduzenten_uploads` und `kleinproduzenten_caddy`. Der Projektordner enthält nur Code und `.env`; Besitzer und Rechte dort stören die Datenbank also nicht.

Sicherung in den Projektordner:

```sh
docker compose exec -T db pg_dump -U kleinproduzenten kleinproduzenten > sicherung.sql
docker compose cp app:/app/data/uploads ./sicherung-bilder
```

Dazu `.env` aufheben. Zurückspielen (ersetzt alle Daten der Instanz; die Meldungen zu `tiger` und `topology` sind harmlos):

```sh
docker compose down -v
docker compose up -d --wait db
docker compose exec -T db psql -U kleinproduzenten kleinproduzenten < sicherung.sql
./install.sh
docker compose cp ./sicherung-bilder/. app:/app/data/uploads
```

Installationen von vor dem 11. Dezember 2026 hatten die Daten im Ordner `data/`. `./install.sh` kopiert sie einmalig in die Volumes und benennt den Ordner in `data.old/` um; wenn alles läuft: `sudo rm -rf data.old`.

## Neu anfangen

Löscht alle Konten, Angebote und Bilder:

```sh
docker compose down -v
./install.sh
```

Das ist auch nötig, wenn beim Start „Please recreate it“ erscheint (Datenbank einer sehr frühen Testversion).

## E-Mail (freiwillig)

Mit einem Mailpostfach bestätigen neue Konten ihre Adresse, „Passwort vergessen?“ funktioniert, und es gibt eine Mail bei neuen Nachrichten. Die Zugangsdaten stehen beim Mailanbieter unter „SMTP“. `install.sh` fragt sie ab; nachträglich in `.env` eintragen und `./install.sh` ausführen:

```sh
SMTP_HOST=smtp.example.org
SMTP_PORT=587               # 465 bei Verschlüsselung von Anfang an
SMTP_USER=ernte@example.org
SMTP_PASSWORD=…
MAIL_FROM=Ernte Dorf A <ernte@example.org>   # leer = SMTP_USER
```

Probe: mit einem zweiten Konto registrieren, die Mail muss ankommen. Fehler stehen in den Logs.

## Zwei-Faktor zurücksetzen

Hat jemand Handy und Notfallcodes verloren:

```sh
docker compose exec db psql -U kleinproduzenten -c "UPDATE users SET totp_secret = NULL WHERE email = 'name@example.org'"
```

## Testdaten

```sh
docker compose exec app npx tsx src/seed.ts   # mit Docker
npm run seed                                  # ohne Docker
```

Legt Anbietende, Angebote, Gespräche, Auszeichnungen, eine Meldung und einen Antrag in der Mecklenburgischen Seenplatte an (`MAP_CENTER=53.5,12.95,9`). Testkonten: `<benutzername>@test.invalid`, Passwort `testpasswort123`; Admin `admin@test.invalid`, Moderation `moderation@test.invalid`, ohne Angebote `kundin@test.invalid`. Echte Konten bleiben unberührt.

Weil das Passwort öffentlich bekannt ist, geht das nur auf einer Instanz unter `localhost`. Auf einem reinen Testserver im Internet: `docker compose exec -e TESTDATEN=ja app npx tsx src/seed.ts`.

## Auf dem eigenen Rechner

`./install.sh` mit leerer Domain, danach https://localhost öffnen (der Browser warnt einmal vor dem Zertifikat).

## Entwickeln ohne Docker

Node.js 22 und PostgreSQL mit PostGIS.

```sh
npm install
cp .env.example .env    # DATABASE_URL anpassen
npm run dev             # Server, startet bei Änderungen neu
npm test                # Tests; mit TEST_DATABASE_URL auch die Ablauftests
npm run typecheck
```
