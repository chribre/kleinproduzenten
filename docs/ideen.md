# Ideen

Gesammelte Ideen, noch nicht geplant.

## Sammelalbum (Gamifizierung)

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

## Apfelroute (Quest)

Teil des Sammelalbums: Eine Route verbindet mehrere Anbietende mit festem Standort, zum Beispiel
eine „Apfelroute“ durch die Obstgärten der Gegend. Wer alle (oder die meisten) besucht hat,
bekommt eine Trophäe. Ein Besuch zählt über den gegenseitigen QR-Scan wie beim Sammelalbum.

- Routen legen Admins an (später vielleicht auch Mitglieder), als Liste von Anbietenden in einer Reihenfolge.
- Auf der Karte als Linie zwischen den Höfen, mit Häkchen an den schon besuchten.
- Nur Anbietende mit festem Standort, die zugestimmt haben, kommen auf eine Route.
- Nutzt die Dauerangebote, damit auf der Route keine Höfe ohne aktuelles Angebot stehen.

## Mehr als Lebensmittel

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
