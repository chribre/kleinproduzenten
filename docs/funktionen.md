# Funktionen

## Angebote und Karte

- Angebote mit Titel, Kategorie, Beschreibung, Menge, Preis (VB, fest oder zu verschenken), Foto, Abholort und Abholzeiten.
- **Produkte:** Beim Tippen des Titels schlägt das Formular Produkte aus der Produktliste vor („Möh“ → „Möhre“, auch über andere Namen wie „Karotte“). Der Titel bleibt frei. Erkennt das Formular ein Produkt am Anfang des Titels („Möhren vom Feld“), wählt es die Kategorie vor und zeigt die Saison; bei Dauerangeboten mit einer zusammenhängenden Saison füllt es auch „Saison von/bis“ aus. Außerhalb der Saison erscheint nur ein freundlicher Hinweis (Lager, Glas, Gewächshaus?), nie eine Sperre. Das erkannte Produkt lässt sich mit „entfernen“ abwählen.
- **Saisonbalken:** Angebote mit Produkt zeigen auf der Angebotsseite und aufgeklappt in der Liste einen Balken über das Jahr (Saisonmonate grün, auch geteilte Saisons wie Spinat im Frühjahr und Herbst) mit einer Markierung für heute. Ganzjährige Produkte haben keinen Balken.
- Laufzeit beim Einstellen wählbar, Vorschlag passend zur Kategorie. Auf Wunsch fragt „Meine Seite“ kurz vor Ablauf, ob verlängert werden soll.
- **Dauerangebote** laufen nicht fest ab, optional mit Saison (z. B. August bis Oktober). Nach etwa zwei Monaten fragt „Meine Seite“ dezent „Gibt es das noch?“; ohne Antwort wird das Angebot nach drei Monaten ausgeblendet, nicht gelöscht.
- Karte über den ganzen Bildschirm. Herausgezoomt farbige Kreise (zusammengefasst), bei wenigen Orten Titel und Preis unter dem Punkt, nah dran eine kleine Liste mit Bildern.
- Liste neben der Karte (auf dem Handy als Blatt zum Hochziehen): neue Angebote zuerst, dann bald endende, reihum je Anbieter. Alle Kacheln gleich hoch.
- **Suche** über alle Angebote, tolerant bei Umlauten; findet Titel, Beschreibung, Anbietende, Kategorien und Auszeichnungen.
- **Filter:** Kategorien, Filtergruppen von Auszeichnungen (z. B. „Bio“) und „Zu verschenken“.
- **Datenschutz:** Öffentlich steht nur ein ungefährer Ort (Raster von etwa 400 m). Hofläden können den genauen Ort freigeben.

## Konten

- Anbieterseite unter `/benutzername` mit Bild, Galerie, Beschreibung, Zeiten, Webseite und allen Angeboten; Angebote unter `/benutzername/nummer`.
- Kontoart **privat** oder **gewerblich**. Manche Kategorien (Wurst und Fleisch) nur für gewerbliche Konten.
- **Nachrichten:** „Anfragen“ unter einem Angebot oder „Nachricht senden“ auf der Anbieterseite. Auch an Anbietende anderer Instanzen (siehe [Föderation](foederation.md)).
- **Folgen:** Angebote gefolgter Anbietender stehen auf „Meine Seite“.
- **Gruppen:** Jede Person kann eine Gruppe gründen und andere per Benutzername einladen; Eingeladene sagen auf „Meine Seite“ zu. Auf der Karte erscheint dann rechts oben in der Liste der Chip „Gruppen“ mit „Alle“ und den eigenen Gruppen (Mehrfachauswahl wie „Filter“). Mit gewählten Gruppen zeigt die Liste die Angebote der Mitglieder im Kartenausschnitt und darüber je Gruppe einen grünen Kasten (höchstens zwei) mit der Zahl der Angebote, die in den letzten 14 Tagen neu dazugekommen sind. Gruppen haben ein freiwilliges Bild (lädt die Gründerin oder der Gründer hoch); „Meine Seite“ zeigt die eigenen Gruppen als Kacheln mit Bild, Name, Mitgliederzahl und Zahl der aktiven Angebote. Die Gruppenseite zeigt die Gesuche („Suche Erdbeeren“, höchstens 160 Zeichen, eines pro Mitglied und Tag, 14 Tage sichtbar) und die Mitglieder als Karten (Bild, Name, Ort, Auszeichnungen). Angebote können „Nur für Gruppe X“ sein: Sie erscheinen nirgends öffentlich und werden nicht föderiert. Wer austritt oder entfernt wird, verliert seine Gruppen-Angebote dort; das Löschen der Gruppe löscht auch sie. Die Gründerin oder der Gründer lädt ein, entfernt Mitglieder und Gesuche und löscht die Gruppe; Sperren bleibt Sache der Moderation, die gemeldete Gruppen-Angebote ansehen kann.
- **E-Mail bestätigen** (nur mit Mailversand, siehe [Installation](installation.md#e-mail-freiwillig)): Neue Konten bestätigen ihre Adresse per Link (48 Stunden gültig), erst dann geht die Anmeldung. Wer sich unbestätigt anmeldet, bekommt einen neuen Link. Dazu kommt „Passwort vergessen?“ mit einem Link, der eine Stunde gilt; danach sind alle Sitzungen abgemeldet. Ohne Mailversand bleibt alles wie vorher. Das erste Konto muss nie bestätigen.
- **Konto und Anmeldung** (`/konto`, verlinkt auf „Meine Seite“): Profilbild, E-Mail und Benutzername (nur Anzeige), Passwort ändern (danach sind andere Geräte abgemeldet) und Zwei-Faktor-Anmeldung auf einer Seite.
- **Zwei-Faktor-Anmeldung** (freiwillig, unter „Konto und Anmeldung“): QR-Code mit einer Authenticator-App (z. B. Aegis, FreeOTP) scannen, danach fragt die Anmeldung nach dem Passwort den sechsstelligen Code. Jeder Code gilt nur einmal. Dazu gibt es 8 Notfallcodes für ein verlorenes Handy. Nach 5 falschen Codes muss das Passwort neu eingegeben werden, nach 10 falschen Codes in 15 Minuten heißt es 15 Minuten warten. Ausschalten geht mit dem Passwort.
- **Schutz vor Raten:** Nach 10 falschen Passwörtern für eine E-Mail-Adresse ist die Anmeldung damit 15 Minuten gesperrt. „Passwort vergessen“ schickt höchstens 3 Mails pro Stunde an dieselbe Adresse.
- **Auszeichnungen** (z. B. „Bioland“, „Natur im Garten“): Admins legen sie an, optional mit Logo; Anbietende wählen sie selbst auf „Meine Seite“ aus oder entfernen sie dort wieder; sie gelten für das ganze Konto und damit für alle Angebote. Auf der Kachel steht ein Siegel-Logo am rechten Rand oder ein Text-Chip mit „+N“; alle stehen auf der Angebotsseite. Von der Moderation geprüfte bekommen ein ✓; zurücknehmen kann das nur ein Admin. Auszeichnungen mit dem Haken „Erst nach Prüfung zeigen“ (z. B. Bio-Siegel) erscheinen nirgends (Angebote, Anbieterseite, Karte, Filter, Suche), bevor die Moderation sie bestätigt hat. Jede Auszeichnung ist ein Link auf ihre Erklärung unter „Über“ (`/ueber#auszeichnung-ID`) mit Logo, Beschreibung und optional einem Link zur offiziellen Seite.

## Rollen

| Rolle | Darf |
| --- | --- |
| Konto | Angebote einstellen, schreiben, folgen, melden (höchstens 5 Meldungen am Tag) |
| Moderation | Seite `/moderation`: Meldungen bearbeiten, Anträge freigeben, Konten sperren (keine Admins, Moderierende nur durch Admins), Auszeichnungen prüfen, Warnungen schicken |
| Admin | zusätzlich Seite `/admin` (Instanz-Einstellungen). Das erste Konto wird Admin. |

## Instanz-Einstellungen (`/admin`)

Von oben nach unten:

- Allgemein: Einleitung auf „Über“ und Impressum (beide auf „Über“), Ausschlussliste von Begriffen. Die Einleitung hat einen Standardtext im Ordner `texte/`; ein geleertes Feld stellt ihn wieder her.
- Aussehen: Logo (steht neben dem Namen in der Kopfzeile; der Browser rechnet beim Hochladen alle Größen aus: Tab-Symbol, Handy-Symbol, Vorschaubild für geteilte Links, Bild des Instanz-Akteurs) und eigenes CSS, z. B. `:root { --green: #6a1b9a; }` für eine andere Hauptfarbe. Die Seite lässt sich als Web-App auf dem Handy installieren. Dunkle Ansicht: folgt der Systemeinstellung, Umschalter rechts in der Kopfzeile.
- Auszeichnungen.
- Produktliste (`/admin/produkte`): Name, andere Namen, Kategorie und Saisonmonate. Etwa 160 Produkte sind vorinstalliert und lassen sich ändern, ergänzen oder löschen.
- Rollen vergeben.
- Neuigkeiten in Markdown (Tabellen, Aufgabenlisten, Bilder vom eigenen Server); Hilfe unter dem Textfeld.
- Verbundene Instanzen, gesperrte oder erlaubte Domains, siehe [Föderation](foederation.md).
- **Gefahrenzone** (rot umrandet, betrifft die ganze Instanz): Registrierung (offen, auf Antrag, nur mit Einladungslink, geschlossen), private Instanz (alles nur für Angemeldete, keine Föderation) und Hausregeln (auf „Über“, bei der Registrierung zu bestätigen; Standardtext in `texte/`). Speichern klappt nur, wenn man den Namen der Instanz (`INSTANCE_NAME`) genau eintippt; das prüft der Server. Darunter die Einladungslinks.

## Was die Seite lädt

Alles kommt vom eigenen Server: Skripte, Schriften, Symbole (grundsätzlich von OpenMoji, CC BY-SA 4.0, für ein einheitliches Bild), die Kartenbibliothek MapLibre. Ausnahmen:

- Kartenkacheln von OpenFreeMap: nur Kartendaten, keine Skripte; einstellbar mit `MAP_STYLE_URL`.
- Fotos von Angeboten anderer Instanzen kommen direkt von dort (siehe [Föderation](foederation.md)).
- Ortssuche: Beim Eintippen eines Ortsnamens (Registrierung, Profil, Angebot) schlägt die Seite Orte vor. Der Browser fragt dafür nur den eigenen Server (`/ortssuche`); der fragt [Photon](https://photon.komoot.io) (OpenStreetMap-Daten). Photon sieht also den Suchbegriff, aber nicht die IP-Adresse der Besucherin. Der Server merkt sich Antworten und fragt höchstens 60-mal pro Minute. Einstellbar mit `PHOTON_URL` (z. B. ein eigener Photon-Server); leer = keine Vorschläge, der Ort lässt sich dann weiter per Karte und Freitext angeben.

Der Browser hält diese Regel selbst ein (Content Security Policy in `src/app.ts`): Skripte nur vom eigenen Server und nie im HTML, Kartendaten nur vom Server des Kartenstils, Fotos von beliebigen https-Servern. Wer einen anderen Kartenstil einträgt, braucht einen, dessen Kacheln, Symbole und Schriften vom selben Server kommen.
