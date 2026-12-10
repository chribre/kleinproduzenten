# Föderation

Instanzen sprechen ActivityPub, wie Mastodon. Die Umsetzung steht in `src/federation/` und kommt ohne zusätzliche Bibliothek aus.

## Was geht

- **Instanzen verbinden:** In den Instanz-Einstellungen unter „Verbundene Instanzen“ die Domain einer anderen Instanz eintragen. Sobald sie zustimmt (automatisch), erscheinen ihre Angebote auch auf eurer Karte. Die Kachel nennt den Server; „Auf … ansehen“ führt zum Original, angefragt wird dort. Umgekehrt entscheidet die andere Instanz selbst, ob sie eure Angebote zeigt.
- **Mastodon:** Jedes Konto ist als `@benutzername@eure-domain` auffindbar, die ganze Instanz als `@instanz@eure-domain`. Wer folgt, sieht neue Angebote als Beiträge; Neuigkeiten kommen über `@instanz`.
- **Aktuell halten:** Bearbeiten, Verlängern, „vergeben“, Löschen, Ausblenden durch die Moderation und Sperren eines Kontos werden an alle Folgenden weitergegeben.
- **Gesperrte Domains:** Mit diesen Servern tauscht die Instanz nichts aus.

## Was bewusst fehlt

- Bilder von anderen Instanzen werden nicht angezeigt, weil der Browser sie sonst von fremden Servern laden würde (Platzhalter in der Kategoriefarbe).
- Nachrichten an Anbietende anderer Instanzen und Folgen von Mastodon-Konten aus der Seite heraus: siehe [ROADMAP](../ROADMAP.md).

## Technik in Kürze

| Teil | Datei |
| --- | --- |
| Adressen (`/ap/u/name`, `/ap/instanz`, `/ap/angebote/1`) | `urls.ts` |
| Schlüsselpaare je Konto und für die Instanz | `keys.ts` |
| HTTP-Signaturen (wie Mastodon) | `signatures.ts` |
| Abrufen und Zustellen, WebFinger, gesperrte Domains | `http.ts` |
| Fremde Akteure zwischenspeichern | `actors.ts` |
| JSON der Akteure, Angebote (`Note`) und Neuigkeiten (`Article`) | `objects.ts` |
| Änderungen hier → Aktivitäten an Folgende | `outbox.ts` |
| Warteschlange mit Wiederholungen (1 Min. bis 12 Std.) | `delivery.ts` |
| Eingehende Aktivitäten | `inbox.ts` |
| Angebote anderer Instanzen | `remote-offers.ts` |
| Instanzen verbinden und trennen | `connections.ts` |
| Endpunkte inkl. WebFinger und NodeInfo | `routes.ts` |

Angebote sind `Note`-Objekte mit Ort (`Place`, nur der ungefähre Punkt) und Ende (`endTime`), dazu die Felder `category`, `price`, `free` und `description` (Namensraum `urn:kleinproduzenten:`). Mastodon zeigt den Text, andere Kleinproduzenten-Instanzen lesen die Felder für ihre Karte.

Zum Ausprobieren lokal: zwei Instanzen auf verschiedenen Ports mit eigener Datenbank starten (`PUBLIC_URL=http://localhost:3001` und `:3002`); im Entwicklungsmodus ist `http://` erlaubt, sonst nur `https://`.
