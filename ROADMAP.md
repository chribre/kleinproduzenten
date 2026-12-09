# Was noch geplant ist

Diese Liste sammelt, was als Nächstes kommt und was bewusst verschoben wurde.
Fertiges steht in der README unter „Was es schon kann“.

## Nächster Meilenstein

### Meilenstein 3: Föderation (ActivityPub)

Instanzen tauschen Angebote untereinander aus, ähnlich wie Mastodon-Server.

- Jede Instanz hat einen eigenen Akteur, der die Angebote ihrer Mitglieder verbreitet.
- Angebote werden als ActivityPub-Objekte veröffentlicht, mit den Feldern für Kleinanzeigen nach FEP-0837.
- Anbietern von anderen Instanzen folgen. Die Tabelle `follows` hat dafür schon die Spalte `ap_id`.
- Nachrichten als Direktnachrichten, die auch Mastodon versteht (`messages.ap_id` ist vorbereitet).
- Neuigkeiten über den Instanz-Akteur verbreiten, damit man sie von Mastodon aus abonnieren kann.
- Gesperrte Instanzen im Adminpanel (Liste von Domains).

## Bewusst verschoben

Diese Punkte sind besprochen, aber für den Anfang nicht nötig.

| Was | Warum verschoben / Idee |
| --- | --- |
| Status „reserviert“ | „Vergeben“ reicht vorerst. |
| Gesuche („Ich suche …“) | Nicht im MVP. Wenn, dann abseits der Karte. |
| E-Mail-Benachrichtigungen | Zum Beispiel bei neuen Nachrichten oder kurz vor Ablauf eines Angebots. Braucht einen Mailserver. |
| Tippfehler-tolerante Suche | Mit der Postgres-Erweiterung `pg_trgm` (Ähnlichkeitssuche), damit „Kürbsi“ „Kürbis“ findet. |
| Eigene Kartenkacheln | Kacheln und Kartenstil kommen derzeit von OpenFreeMap. Mit einer eigenen PMTiles-Datei für die Region wäre die Instanz ganz unabhängig. |
| Handy: Punkt hinter dem Listenblatt | Wählt man ein Angebot und das Blatt klappt halb auf, kann der hervorgehobene Punkt dahinter liegen. |
| Gruppen unterhalb einer Instanz | Zum Beispiel Ortsteile oder Vereine mit eigener Ansicht. |
| Ortsdaten automatisch löschen | Genaue Orte abgelaufener Angebote nach 30 Tagen entfernen. |
| Geprüfte Auszeichnungen | Auszeichnungen sind bisher Selbstauskunft. Später könnten Admins einzelne als „geprüft“ markieren (z. B. nach Vorlage des Öko-Zertifikats). |
| Instanzname und Logo im Adminpanel | Name kommt bisher aus `INSTANCE_NAME` in der `.env`. Später im Adminpanel änderbar, dazu ein Logo neben dem Namen. Farben gehen schon über „Eigenes CSS“. |
| Anbindung an Warenwirtschaft | Gewerbliche Anbieter könnten Angebote später automatisch aus ihrem Warenwirtschafts- oder Kassensystem einstellen und abmelden lassen (z. B. über eine kleine API mit Zugangsschlüssel pro Konto). Die Kontoart „gewerblich“ gibt es schon. |
| Vollständiger Lizenztext | `LICENSE` enthält bisher nur den AGPL-Hinweis, der volle Text fehlt noch. |

## Ideen

### Sammelalbum (Gamifizierung)

Idee von Christian, um die Freude am Teilen zu stärken: Jede Person hat einen eigenen QR-Code.
Bei der Abholung scannen sich beide gegenseitig und haben die andere Person „gesammelt“.
Im Sammelalbum gibt es Abzeichen, zum Beispiel für die ersten 5 Abholungen, 10 verschiedene Anbietende
oder Angebote aus allen Kategorien.

Datenschutz: Ein Album zeigt, wer sich mit wem getroffen hat. Daran lässt sich ablesen, wer wo
einkauft, und über die Orte der Anbietenden auch, wo jemand unterwegs ist. Deshalb:

- Mitmachen nur freiwillig, abschaltbar; ausgeschaltet wird das Album gelöscht.
- Album standardmäßig privat. Öffentlich höchstens Zählwerte und Abzeichen („12 Abholungen“), keine Namen.
- Ein Eintrag entsteht nur, wenn beide bestätigen (gegenseitiges Scannen), nicht durch einseitiges Scannen eines Fotos.
- QR-Code jederzeit erneuerbar, damit ein abfotografierter Code wertlos wird.
- Beim Scan keinen Ort und keine genaue Uhrzeit speichern, höchstens das Datum.
- Nicht föderieren: Das Album bleibt auf der eigenen Instanz.
- Der QR-Code wird auf dem eigenen Server erzeugt (keine externen Dienste).

### Apfelroute (Quest)

Teil des Sammelalbums: Eine Route verbindet mehrere Anbietende mit festem Standort, zum Beispiel
eine „Apfelroute“ durch die Obstgärten der Gegend. Wer alle (oder die meisten) besucht hat,
bekommt eine Trophäe. Ein Besuch zählt über den gegenseitigen QR-Scan wie beim Sammelalbum.

- Routen legen Admins an (später vielleicht auch Mitglieder), als Liste von Anbietenden in einer Reihenfolge.
- Auf der Karte als Linie zwischen den Höfen, mit Häkchen an den schon besuchten.
- Nur Anbietende mit festem Standort, die zugestimmt haben, kommen auf eine Route.
- Nutzt die Dauerangebote, damit auf der Route keine Höfe ohne aktuelles Angebot stehen.

### Mehr als Lebensmittel

Idee von Christian: Struktur und Form der Seite tragen auch andere Dinge, die man in der Nachbarschaft teilt.

- **Leihgeräte und Werkzeuge** (Häcksler, Leiter, Mostpresse): passen fast ohne Änderung. Statt „vergeben“ bräuchte es „verliehen bis …“, danach ist das Angebot wieder da. Ein Leihgerät ist im Grunde ein Dauerangebot.
- **Kleine Unterstützungsangebote** (Hilfe beim Ernten, Rasenmähen, Fahrdienst): ebenfalls wie Angebote, nur ohne Menge und meist ohne Preis.
- **Veranstaltungen** (Pflanzentauschbörse, gemeinsames Mosten): schwieriger, weil sie einen Termin haben statt einer Laufzeit. Auf der Karte nur bis zum Ende des Termins sichtbar. In ActivityPub gibt es dafür den Typ `Event`, den z. B. Mobilizon und Gancio verstehen.

Was im Datenmodell nötig wäre:

- Kategorien stehen bisher fest im Code (`src/offers/categories.ts`). Sie müssten in eine Tabelle, damit Admins eigene anlegen können, z. B. eine Gruppe „Leihen“ mit eigenen Symbolen und Farben.
- Eine Spalte „Art“ an `offers` (Lebensmittel, Leihen, Hilfe, Veranstaltung), damit Formular und Anzeige passende Felder zeigen. Menge und Einheit sind nur bei Lebensmitteln sinnvoll.
- Für Veranstaltungen: Beginn und Ende als Datum mit Uhrzeit (`starts_at`/`ends_at` gibt es schon, sie bedeuten heute „sichtbar von/bis“).
- Für Leihgeräte: ein Status „verliehen“ mit Rückgabedatum.
- Die Ausschlussliste und die Hausregeln zu Lebensmitteln gelten dann nur für die Art „Lebensmittel“.
