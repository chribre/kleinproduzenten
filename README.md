# Kleinproduzenten

Kartenbasierte Kleinanzeigen für Lebensmittel aus Garten und Hof: Ernteüberschüsse, Eingemachtes, Eier, Honig. Gemeinden und Gruppen betreiben ihre eigene Instanz mit eigenen Regeln. Instanzen verbinden sich über ActivityPub; Mastodon-Nutzende können Anbietenden folgen.

## Installation

Auf einem Server mit Docker, dessen Domain auf ihn zeigt, als normaler Nutzer:

```sh
git clone <repository> kleinproduzenten && cd kleinproduzenten
./install.sh
```

Aktualisieren: `git pull && ./install.sh`. Das erste Konto, das sich registriert, wird Admin. Details: [docs/installation.md](docs/installation.md).

## Dokumentation

- [Funktionen](docs/funktionen.md): was die Seite kann, Rollen, Moderation, Einstellungen
- [Föderation](docs/foederation.md): Instanzen verbinden, Nachrichten über Instanzgrenzen, Mastodon
- [Installation und Entwicklung](docs/installation.md): Server, lokal, Testdaten, Tests
- [Aufbau des Codes](docs/code.md)
- [Verwendete freie Software und Daten](docs/bibliotheken.md)
- [Roadmap](ROADMAP.md) und [Ideen](docs/ideen.md)

## Lizenz

AGPL-3.0-or-later. Symbole: [OpenMoji](https://openmoji.org/), CC BY-SA 4.0 (Nachweise in `public/kategorien/`, `public/produkte/` und `public/symbole/`).
