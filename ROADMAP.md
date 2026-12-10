# Roadmap

Geplant oder bewusst verschoben. Größere Ideen stehen in [docs/ideen.md](docs/ideen.md).

- **Föderation ausbauen:** Nachrichten an Anbietende auf anderen Instanzen, Bilder von anderen Instanzen (über den eigenen Server), Angebotsformat nach FEP-0837.
- **E-Mail-Benachrichtigungen:** bei neuen Nachrichten oder kurz vor Ablauf (Mailversand über `src/mail.ts` gibt es schon).
- **Zwei-Faktor als Pflicht für Admins und Moderation:** Schalter in `/admin`; ohne eingeschaltete Zwei-Faktor-Anmeldung führt jede Seite zu „Anmeldung absichern“. Dazu ein Knopf in der Kontenliste, um die Zwei-Faktor-Anmeldung eines Kontos zurückzusetzen.
- **Eigene Kartenkacheln:** PMTiles-Datei für die Region statt OpenFreeMap, damit die Instanz nichts Externes mehr lädt.
- **Gebiet für die Anmeldung (Geofence):** Admin legt in `/admin` ein Gebiet fest (z. B. Mecklenburg-Vorpommern). Wer bei der Registrierung einen Standort außerhalb wählt, wird abgelehnt und gar nicht erst zur Freigabe vorgeschlagen.
- **Instanzname und Logo** in den Instanz-Einstellungen statt in `.env`.
- **Tippfehler-tolerante Suche** mit `pg_trgm`.
- **Ortsdaten aufräumen:** genaue Orte abgelaufener Angebote nach 30 Tagen löschen.
- **Gruppen über Instanzgrenzen** (Mitglieder anderer Server; braucht private Zustellung per ActivityPub).
- **Saisonkalender:** Seite mit allen Produkten als Saisonbalken untereinander, Markierung für heute (aus der Produktliste).
- **Warenwirtschaft:** API mit Zugangsschlüssel für gewerbliche Konten.
- **Vollständiger Lizenztext** in `LICENSE`.

Bewusst nicht vorgesehen: Status „reserviert“ („vergeben“ reicht), Gesuche auf der Karte.
