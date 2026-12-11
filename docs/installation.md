# Installation und Entwicklung

## Server

Voraussetzungen: ein Server mit [Docker](https://docs.docker.com/engine/install/) (2 GB RAM reichen für 50 bis 100 Nutzende), eine Domain, deren DNS-Eintrag auf den Server zeigt, offene Ports 80 und 443.

```sh
git clone <repository> kleinproduzenten && cd kleinproduzenten
./install.sh
```

Das Skript fragt Domain, Namen, Kartenmitte und freiwillig ein Mailpostfach, schreibt `.env` mit einem zufälligen Datenbank-Passwort und startet App, Datenbank und Caddy. Caddy holt das HTTPS-Zertifikat selbst. Danach sofort das erste Konto anlegen: es wird Admin.

- Aktualisieren: `git pull && docker compose up -d --build` (Migrationen laufen beim Start).
- Logs: `docker compose logs -f app`
- Daten liegen in `data/` (Datenbank, Bilder, Zertifikate). Für eine Sicherung diesen Ordner kopieren, am besten bei gestopptem `docker compose stop`.

Alle Einstellungen stehen in [.env.example](../.env.example).

## E-Mail (freiwillig)

Mit einem Mailpostfach bestätigen neue Konten ihre Adresse, und „Passwort vergessen?“ funktioniert. Ohne läuft alles wie vorher. Die Zugangsdaten stehen beim Mailanbieter unter „SMTP“ (fragt `install.sh` ab, sonst in `.env` eintragen und `docker compose up -d` ausführen):

```sh
SMTP_HOST=smtp.example.org
SMTP_PORT=587               # 465 bei Verschlüsselung von Anfang an
SMTP_USER=ernte@example.org
SMTP_PASSWORD=…
MAIL_FROM=Ernte Dorf A <ernte@example.org>   # leer = SMTP_USER
```

Probe: mit einem zweiten Konto registrieren, die Mail muss ankommen. Fehler stehen in `docker compose logs app`.

## Zwei-Faktor zurücksetzen

Hat jemand Handy und Notfallcodes verloren, schaltet die Instanzleitung die Zwei-Faktor-Anmeldung für das Konto ab:

```sh
docker compose exec db psql -U kleinproduzenten -c "UPDATE users SET totp_secret = NULL WHERE email = 'name@example.org'"
```

## Datenbank neu anlegen

Nötig für Testinstallationen von vor dem Dezember 2026: Damals bestand das Schema aus 16 einzelnen Dateien, heute aus `migrations/001_schema.sql`. Beim Start erscheint dann der Hinweis „Please recreate it“. Alle Konten und Angebote gehen dabei verloren.

```sh
docker compose down
sudo rm -rf data/postgres data/uploads
docker compose up -d --build
docker compose exec app npx tsx src/seed.ts   # Testdaten, falls gewünscht
```

## Auf dem eigenen Rechner

```sh
./install.sh        # Domain leer lassen = localhost
```

Danach unter https://localhost (der Browser warnt einmal vor dem Zertifikat).

## Testdaten

```sh
docker compose exec app npx tsx src/seed.ts   # mit Docker
npm run seed                                  # ohne Docker
```

Legt Anbietende, Betriebe, Angebote, Gespräche, Auszeichnungen, eine Meldung und einen Antrag in der Mecklenburgischen Seenplatte an (`MAP_CENTER=53.5,12.95,9`). Alle Testkonten: `<benutzername>@test.invalid`, Passwort `testpasswort123`; Admin `admin@test.invalid`, Moderation `moderation@test.invalid`, ohne Angebote `kundin@test.invalid`. Echte Konten bleiben unberührt.

Weil das Passwort der Testkonten öffentlich bekannt ist, legt das Skript Testdaten nur auf einer Instanz unter `localhost` an. Auf einem reinen Testserver im Internet: `docker compose exec -e TESTDATEN=ja app npx tsx src/seed.ts`.

## Entwickeln ohne Docker

Node.js 22 und PostgreSQL mit PostGIS.

```sh
npm install
cp .env.example .env    # DATABASE_URL anpassen
npm run dev             # Server, startet bei Änderungen neu
npm test                # Tests; mit TEST_DATABASE_URL auch die Ablauftests
npm run typecheck
```
