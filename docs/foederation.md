# Föderation

Instanzen sprechen ActivityPub, wie Mastodon. Die Umsetzung steht in `src/federation/` und kommt ohne zusätzliche Bibliothek aus.

## Was geht

- **Instanzen verbinden:** In den Instanz-Einstellungen unter „Verbundene Instanzen“ die Domain einer anderen Instanz eintragen. Sobald sie zustimmt (automatisch), erscheinen ihre Angebote mit Foto auch auf eurer Karte. Die Kachel nennt den Server; „Auf … ansehen“ führt zum Original. Umgekehrt entscheidet die andere Instanz selbst, ob sie eure Angebote zeigt.
- **Konten auf anderen Instanzen folgen:** Auf „Meine Seite“ `@name@andere-instanz.de` eintragen. Nach der Bestätigung erscheinen dessen Angebote dort und auf der Karte, aber nur für die Person, die folgt. Ein Klick auf den Namen öffnet die Anbieterseite hier (`/extern/name@andere-instanz.de`, nur angemeldet). Sie wird bei jedem Aufruf frisch von der anderen Instanz geholt und nicht gespeichert. Antwortet die andere Instanz nicht, gibt es einen Hinweis mit der Wahl, weiter zu folgen oder zu entfolgen. Das geht nur bei anderen Kleinproduzenten-Instanzen (erkannt an deren NodeInfo), denn Beiträge von Mastodon & Co. haben keinen Ort und würden nie erscheinen.
- **Nachrichten über Instanzgrenzen:** „Nachricht schreiben“ an einem Angebot einer anderen Instanz öffnet hier ein Formular. Die Nachricht geht als Direktnachricht (wie bei Mastodon) an die anbietende Person, Antworten landen hier unter „Nachrichten“. Umgekehrt kommen Anfragen von dort hier an. Auch Mastodon-Nutzende können Anbietenden hier eine Direktnachricht schicken und bekommen die Antwort in Mastodon.
- **Mastodon:** Jedes Konto ist als `@benutzername@eure-domain` auffindbar, die ganze Instanz als `@instanz@eure-domain`. Wer folgt, sieht neue Angebote als Beiträge; Neuigkeiten kommen über `@instanz`.
- **Aktuell halten:** Bearbeiten, Verlängern, „vergeben“, Löschen, Ausblenden durch die Moderation und Sperren eines Kontos werden an alle Folgenden weitergegeben.
- **Regel für andere Server** (Instanz-Einstellungen): „mit allen außer den gesperrten“ oder „nur mit den erlaubten“. Gesperrte Domains sind immer gesperrt. Die Regel gilt für Instanz-Verbindungen und für Konten, denen Nutzende folgen; Angebote von Servern, die nicht mehr erlaubt sind, verschwinden sofort von der Karte.
- **Private Instanz:** Ein Schalter in der „Gefahrenzone“ der Instanz-Einstellungen. Ohne Anmeldung sind nur Anmelden, Registrieren und „Über“ erreichbar, und die Instanz tauscht nichts mit anderen Servern aus. Was vorher schon an andere Server ging, bleibt dort, bis es abläuft.

## Ausnahme von „alles vom eigenen Server“: Fotos anderer Instanzen

Fotos von Angeboten anderer Instanzen lädt der Browser direkt von dort. Diese Instanz übernimmt nur Bildadressen vom Server des Angebots selbst (`https://`), keine von Dritten. Damit das geht, erlauben `/uploads/` und die Beispielbilder das Laden von anderen Seiten (`Cross-Origin-Resource-Policy: cross-origin`). Die andere Instanz sieht dabei, wie bei jedem Bild, die IP-Adresse der Besucherin; die Seite, von der aus geladen wird, verrät der Browser nicht (`Referrer-Policy: no-referrer`). Antwortet der Server nicht, erscheint der Platzhalter in der Kategoriefarbe. Die Ausnahme gilt nur für diese Fotos; Skripte, Schriften und Symbole kommen weiterhin nur vom eigenen Server.

Möglich wäre später ein Zwischenspeicher auf dem eigenen Server (etwa 50 Zeilen: Bild abholen, Größe und Typ prüfen, ablegen). Dann sähe die andere Instanz keine IP-Adressen mehr.

## Technik in Kürze

| Teil | Datei |
| --- | --- |
| Adressen (`/ap/u/name`, `/ap/instanz`, `/ap/angebote/1`) | `urls.ts` |
| Schlüsselpaare je Konto und für die Instanz | `keys.ts` |
| HTTP-Signaturen (wie Mastodon) | `signatures.ts` |
| Abrufen und Zustellen, WebFinger, Regel für andere Server; nie Adressen im eigenen Netz (z. B. die Datenbank), auch nicht über Weiterleitungen | `http.ts` |
| Fremde Akteure zwischenspeichern | `actors.ts` |
| JSON der Akteure, Angebote (`Note`) und Neuigkeiten (`Article`) | `objects.ts` |
| Änderungen hier → Aktivitäten an Folgende | `outbox.ts` |
| Warteschlange mit Wiederholungen (1 Min. bis 12 Std.) | `delivery.ts` |
| Eingehende Aktivitäten | `inbox.ts` |
| Angebote anderer Instanzen | `remote-offers.ts` |
| Instanzen verbinden und trennen | `connections.ts` |
| Einzelnen Konten anderer Instanzen folgen | `follows.ts` |
| Direktnachrichten senden und empfangen | `messages.ts` |
| Anbieterseite anderer Instanzen (live abgerufen) | `remote-profile.ts` |
| Endpunkte inkl. WebFinger und NodeInfo | `routes.ts` |

Angebote sind `Note`-Objekte mit Ort (`Place`, nur der ungefähre Punkt) und Ende (`endTime`), dazu die Felder `category`, `price`, `free` und `description` (Namensraum `urn:kleinproduzenten:`). Mastodon zeigt den Text, andere Kleinproduzenten-Instanzen lesen die Felder für ihre Karte.

Zum Ausprobieren lokal: zwei Instanzen auf verschiedenen Ports mit eigener Datenbank starten (`PUBLIC_URL=http://localhost:3001` und `:3002`); im Entwicklungsmodus ist `http://` erlaubt, sonst nur `https://`.
