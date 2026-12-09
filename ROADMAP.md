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
- Braucht die Dauerangebote (unten), sonst stehen auf der Route Höfe ohne aktuelles Angebot.

### Dauerangebote (Voraussetzung für Routen, auch allein nützlich)

Manches gibt es immer wieder: Äpfel die ganze Saison über, Ziegenkäse das ganze Jahr.
Heute muss man solche Angebote immer wieder verlängern oder neu einstellen.

Vorschlag (noch nicht entschieden):

- Beim Erstellen die Laufzeit „Dauerangebot“ wählen, optional mit Saison (z. B. August bis Oktober).
- Ein Dauerangebot läuft nicht ab. Außerhalb der Saison ist es automatisch ausgeblendet und erscheint im nächsten Jahr wieder.
- Damit keine verwaisten Angebote auf der Karte stehen, fragt die Seite etwa alle 30 Tage
  „Gibt es das noch?“ (wie heute die Verlängerungsfrage). Ohne Antwort wird das Angebot ausgeblendet, nicht gelöscht.
- Einfachere Alternative, falls das reicht: Abgelaufene Angebote mit einem Klick „erneut einstellen“.
