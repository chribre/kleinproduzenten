// HTML of the instance settings (/admin): one page with all sections.
// Order: everyday things first, the "Gefahrenzone" (affects the whole instance) last.
// Reports, applications and accounts are on the moderation page (views/moderation.ts).

import { logoUrl, uploadUrl } from '../uploads.ts';
import { asset } from './asset.ts';
import { PAGE_SIZE, searchField } from './paged.ts';
import { html } from 'hono/html';
import { config } from '../config.ts';
import {
  REGISTRATION_MODES,
  type News,
  type Settings,
} from '../admin/repository.ts';
import type { Badge } from '../badges/repository.ts';
import type { Account } from '../admin/repository.ts';
import type { Connection } from '../federation/connections.ts';
import { INSTANCE_USERNAME, localHost } from '../federation/urls.ts';

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: config.timeZone });

export function adminPage(data: {
  settings: Settings;
  logo: string | null; // name of the instance logo, see uploads.ts
  saved: string; // which form was just saved: allgemein, aussehen, gefahrenzone
  dangerError: string; // danger zone not saved (instance name missing or wrong)
  invites: { code: string; created_at: Date }[];
  news: News[];
  badges: Badge[];
  accounts: Account[]; // for granting roles
  connections: Connection[]; // instances we follow
  instanceFollowers: { domain: string; count: number }[]; // who follows this instance
  connectError: string;
}) {
  const { settings, saved, news, badges, accounts } = data;
  const moderators = accounts.filter((a) => a.is_moderator && !a.is_admin);
  const candidates = accounts.filter((a) => a.status === 'active' && !a.is_moderator && !a.is_admin);

  return html`
  <h1>Instanz-Einstellungen</h1>
  <p class="sensitive-note">Nur für Admins. Änderungen auf dieser Seite gelten sofort für die ganze Instanz und alle Mitglieder.
    Meldungen, Anträge und Konten stehen auf der Seite <a href="/moderation">Moderation</a>.</p>
  <p class="admin-toc">
    <a href="#allgemein">Allgemein</a> ·
    <a href="#aussehen">Aussehen</a> ·
    <a href="#auszeichnungen">Auszeichnungen</a> ·
    <a href="#produkte">Produkte</a> ·
    <a href="#rollen">Rollen</a> ·
    <a href="#neuigkeiten">Neuigkeiten</a> ·
    <a href="#instanzen">Verbundene Instanzen</a> ·
    <a href="#gefahrenzone" class="danger">Gefahrenzone</a>
  </p>

  <section id="allgemein" class="admin-section">
    <h2>Allgemein</h2>
    ${saved === 'allgemein' ? html`<p class="notice">Gespeichert.</p>` : ''}
    <form method="post" action="/admin/einstellungen" class="offer-form">
      <label>Text auf „Über“
        <textarea name="about_text" rows="4" maxlength="5000" placeholder="Worum geht es auf dieser Instanz?">${settings.about_text}</textarea>
        <span class="hint">Einleitung oben auf der Seite „Über“. Feld leeren und speichern: zurück zum Standardtext.</span>
      </label>
      <label>Impressum
        <textarea name="imprint" rows="6" maxlength="5000" placeholder="Name und Anschrift der Betreibenden, Kontakt">${settings.imprint}</textarea>
        <span class="hint">Steht auf der Seite „Über“.</span>
      </label>
      <label>Ausschlussliste (ein Begriff pro Zeile)
        <textarea name="blocked_terms" rows="5" maxlength="5000" placeholder="z. B. Rohmilch&#10;Pilze">${settings.blocked_terms}</textarea>
        <span class="hint">Angebote, deren Titel oder Beschreibung einen dieser Begriffe enthält, werden abgelehnt.</span>
      </label>
      <button type="submit" class="button">Speichern</button>
    </form>
  </section>

  ${appearanceSection(data)}

  <section id="auszeichnungen" class="admin-section">
    <h2>Auszeichnungen</h2>
    <p class="hint">Eigenschaften, die Anbietende für ihr Konto auswählen können (sie gelten für alle ihre Angebote),
      z. B. „Öko-zertifiziert“ oder „Naturnaher Garten“. Ohne Haken bei „Erst nach Prüfung“ ist es eine Selbstauskunft; falsche Angaben können gemeldet werden.
      Alle stehen mit Erklärung und Link auf der Seite <a href="/ueber#auszeichnungen">Über</a>; ein Klick auf eine Auszeichnung führt dorthin.</p>
    ${badges.length === 0
      ? html`<p class="meta">Noch keine Auszeichnungen.</p>`
      : html`${searchField('auszeichnungen-liste', badges.length, 'Auszeichnung suchen …')}
        <ul class="invite-list" id="auszeichnungen-liste" data-page="${PAGE_SIZE}">${badges.map(
          (b) => html`<li>${b.image_path ? html`<img class="badge-logo" src="${uploadUrl(b.image_path)}" alt="">` : ''}<strong>${b.name}</strong>${b.description ? html` <span class="meta">– ${b.description}</span>` : ''}${b.filter_group ? html` <span class="meta">(im Filter als „${b.filter_group}“)</span>` : ''}${b.needs_check ? html` <span class="meta">(erst nach Prüfung sichtbar)</span>` : ''}
            <form method="post" action="/admin/auszeichnungen/${b.id}/loeschen" class="inline"
              onsubmit="return confirm('Auszeichnung löschen? Sie verschwindet auch bei allen Konten.')">
              <button type="submit" class="link danger">Löschen</button>
            </form>
            ${badgeEditForm(b)}</li>`,
        )}</ul>`}
    <details class="badge-edit">
      <summary>Auszeichnung hinzufügen</summary>
    <form method="post" action="/admin/auszeichnungen" class="offer-form" enctype="multipart/form-data">
      <label>Name <input name="name" required minlength="2" maxlength="40" placeholder="z. B. Naturnaher Garten"></label>
      <label>Kurze Erklärung (freiwillig) <input name="description" maxlength="200" placeholder="z. B. ausgezeichnet von der Aktion „Natur im Garten“"></label>
      <label>Im Kartenfilter anbieten als (freiwillig)
        <input name="filter_group" maxlength="40" placeholder="z. B. Bio"></label>
      <label>Link zur offiziellen Seite (freiwillig)
        <input name="url" maxlength="200" placeholder="z. B. www.bioland.de"></label>
      <p class="hint">Gleicher Name bei mehreren Auszeichnungen fasst sie im Filter zusammen,
        z. B. „Bioland“ und „Öko-zertifiziert“ beide als „Bio“. Leer lassen, wenn sie nicht im Filter stehen soll.</p>
      <label>Bild, z. B. Logo eines Gütesiegels (freiwillig, JPEG, PNG oder WebP)
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
      <label class="check"><input type="checkbox" name="needs_check" checked>
        Erst nach Prüfung durch die Moderation zeigen (für geschützte Siegel wie Bio)</label>
      <button type="submit" class="button">Hinzufügen</button>
    </form>
    </details>
  </section>

  <section id="produkte" class="admin-section">
    <h2>Produkte</h2>
    <p class="hint">Liste der Produkte mit anderen Namen und Saison, z. B. „Möhre“ (auch „Karotte“), Juni bis November.
      Das Angebotsformular schlägt sie beim Tippen vor und zeigt am Angebot einen Saisonbalken.</p>
    <p><a class="button secondary" href="/admin/produkte">Produkte bearbeiten</a></p>
  </section>

  <section id="rollen" class="admin-section">
    <h2>Rollen</h2>
    <p class="hint">Moderierende bearbeiten Meldungen, geben Anträge frei, sperren Konten, prüfen Auszeichnungen
      und verschicken Warnungen. Diese Seite hier sehen sie nicht. Am besten sind es mehrere Personen,
      damit nicht alles an einer hängt.</p>
    ${moderators.length === 0
      ? html`<p class="meta">Noch niemand in der Moderation.</p>`
      : html`${searchField('rollen-liste', moderators.length, 'Name suchen …')}
        <ul class="invite-list" id="rollen-liste" data-page="${PAGE_SIZE}">${moderators.map(
          (a) => html`<li><a href="/${a.username}">${a.display_name}</a> <span class="meta">@${a.username}</span>
            <form method="post" action="/admin/moderation/${a.id}/entziehen" class="inline"><button type="submit" class="link danger">Rolle entziehen</button></form></li>`,
        )}</ul>`}
    <form method="post" action="/admin/moderation" class="inline-form">
      <input name="account" list="moderations-kandidaten" required autocomplete="off" aria-label="Konto"
        placeholder="Name oder @benutzername tippen …">
      <datalist id="moderations-kandidaten">
        ${candidates.map((a) => html`<option value="@${a.username}">${a.display_name}</option>`)}
      </datalist>
      <button type="submit">Zur Moderation machen</button>
    </form>
  </section>

  <section id="neuigkeiten" class="admin-section">
    <h2>Neuigkeiten</h2>
    <p><a class="button" href="/admin/neuigkeiten/neu">Neuen Beitrag schreiben</a></p>
    ${searchField('neuigkeiten-liste', news.length, 'Beitrag suchen …')}
    <div id="neuigkeiten-liste" data-page="${PAGE_SIZE}">${news.map(
      (n) => html`<div class="admin-item">
        <strong>${n.title}</strong> <span class="meta">${dateFormat.format(n.created_at)}</span>
        <div class="admin-actions">
          <a href="/neuigkeiten/${n.id}">Ansehen</a>
          <a href="/admin/neuigkeiten/${n.id}">Bearbeiten</a>
          <form method="post" action="/admin/neuigkeiten/${n.id}/loeschen" onsubmit="return confirm('Beitrag löschen?')">
            <button type="submit" class="link danger">Löschen</button>
          </form>
        </div>
      </div>`,
    )}</div>
  </section>

  ${federationSection(data)}

  ${dangerZone(data)}
  <script src="${asset('table-filter.js')}"></script>`;
}

// Logo and custom CSS
function appearanceSection(data: Parameters<typeof adminPage>[0]) {
  const { logo, settings, saved } = data;
  return html`
  <section id="aussehen" class="admin-section">
    <h2>Aussehen</h2>
    <h3>Logo</h3>
    <p>Steht links neben „${config.instanceName}“ in der Kopfzeile. Daraus entstehen automatisch
      das Symbol im Browser-Tab, das Symbol auf dem Handy-Startbildschirm und das Vorschaubild,
      wenn jemand einen Link zu dieser Instanz teilt.</p>
    ${logo
      ? html`<div class="logo-preview">
          <img src="${logoUrl(logo, 'kopf')}" alt="Logo in der Kopfzeile" height="48">
          <img src="${logoUrl(logo, '180')}" alt="Symbol auf dem Handy" width="60" height="60">
          <img src="${logoUrl(logo, '32')}" alt="Symbol im Browser-Tab" width="16" height="16">
        </div>
        <form method="post" action="/admin/logo/loeschen" class="inline">
          <button type="submit" class="link">Logo entfernen</button>
        </form>`
      : html`<p class="hint">Noch kein Logo. Ohne Logo steht nur der Name in der Kopfzeile.</p>`}
    <form id="logo-form" class="offer-form">
      <label>${logo ? 'Neues Logo' : 'Logo hochladen'}
        <input type="file" id="logo-file" accept="image/png,image/jpeg,image/webp,image/svg+xml" required>
        <span class="hint">Am besten quadratisch und mindestens 512 × 512 Pixel groß, mit durchsichtigem Hintergrund (PNG oder SVG).</span>
      </label>
      <button type="submit" class="button">Hochladen</button>
      <span id="logo-status" class="hint" role="status"></span>
    </form>
    <script src="${asset('logo-upload.js')}"></script>

    <h3>Eigenes CSS (freiwillig)</h3>
    ${saved === 'aussehen' ? html`<p class="notice">Gespeichert.</p>` : ''}
    <form method="post" action="/admin/aussehen" class="offer-form">
      <label>CSS
        <textarea name="custom_css" rows="6" maxlength="20000" spellcheck="false" class="code"
          placeholder=":root { --green: #6a1b9a; }">${settings.custom_css}</textarea>
        <span class="hint">Passt das Aussehen dieser Instanz an und überschreibt die normale Gestaltung.
          Für eine andere Hauptfarbe reicht <code>:root { --green: #6a1b9a; --green-light: #f3e5f5; }</code>.
          Alle Farben, Ecken und Schatten stehen als Variablen oben in <code>public/style.css</code>.
          Farben für die dunkle Ansicht gehören in <code>:root[data-theme="dark"] { … }</code>.
          Bitte keine Schriften oder Bilder von fremden Servern einbinden (<code>url(https://…)</code>, <code>@import</code>):
          Diese Seite lädt grundsätzlich nichts von außerhalb.</span>
      </label>
      <button type="submit" class="button">Speichern</button>
    </form>
  </section>`;
}

// Settings that change the whole instance at once: who may join, who may
// look, which rules everyone agreed to. Saving needs the instance name typed
// in (checked on the server). Invite links belong here, they let people in.
function dangerZone(data: Parameters<typeof adminPage>[0]) {
  const { settings, saved, dangerError, invites } = data;
  return html`
  <section id="gefahrenzone" class="admin-section danger-zone">
    <h2>Gefahrenzone</h2>
    <p>Diese Einstellungen betreffen die <strong>ganze Instanz</strong> und alle Mitglieder sofort.
      Bitte nur ändern, wenn das mit der Gruppe abgesprochen ist.</p>
    ${saved === 'gefahrenzone' ? html`<p class="notice">Gespeichert.</p>` : ''}
    ${dangerError ? html`<p class="errors" role="alert">${dangerError}</p>` : ''}
    <form method="post" action="/admin/gefahrenzone" class="offer-form">
      <fieldset>
        <legend>Registrierung</legend>
        ${Object.entries(REGISTRATION_MODES).map(
          ([mode, label]) => html`<label class="check">
            <input type="radio" name="registration_mode" value="${mode}" ${settings.registration_mode === mode ? 'checked' : ''}> ${label}
          </label>`,
        )}
      </fieldset>
      <fieldset>
        <legend>Sichtbarkeit</legend>
        <label class="check"><input type="checkbox" name="is_private" ${settings.is_private ? 'checked' : ''}> Private Instanz</label>
        <span class="hint">Ohne Anmeldung sind nur Anmelden, Registrieren und „Über“ (Hausregeln, Impressum) erreichbar.
          Die Instanz tauscht dann nichts mit anderen Servern aus.</span>
      </fieldset>
      <label>Hausregeln
        <textarea name="house_rules" rows="8" maxlength="10000" placeholder="Was ist hier erlaubt, was nicht?">${settings.house_rules}</textarea>
        <span class="hint">Stehen auf der Seite „Über“. Bei der Registrierung muss man sie bestätigen.
          Feld leeren und speichern: zurück zu den Standardregeln.</span>
      </label>
      <label>Zur Bestätigung den Namen der Instanz eintippen: <strong>${config.instanceName}</strong>
        <input name="confirm" required autocomplete="off" spellcheck="false">
      </label>
      <button type="submit" class="button danger-button">Änderungen für die ganze Instanz speichern</button>
    </form>

    <h3 id="einladungen">Einladungslinks</h3>
    <p class="hint">Gilt im Modus „Nur mit Einladung“. Jeder Link kann einmal benutzt werden.
      Wer ihn hat, kann ein Konto anlegen, also nur gezielt weitergeben.</p>
    <form method="post" action="/admin/einladungen"><button type="submit">Neuen Einladungslink erzeugen</button></form>
    ${invites.length === 0
      ? html`<p class="meta">Keine offenen Einladungen.</p>`
      : html`${searchField('einladungen-liste', invites.length, 'Einladung suchen …')}
        <ul class="invite-list" id="einladungen-liste" data-page="${PAGE_SIZE}">${invites.map(
          (i) => html`<li>
            <code>${config.publicUrl}/registrieren?einladung=${i.code}</code>
            <span class="meta">${dateFormat.format(i.created_at)}</span>
            <form method="post" action="/admin/einladungen/${i.code}/loeschen" class="inline">
              <button type="submit" class="link danger">Löschen</button>
            </form>
          </li>`,
        )}</ul>`}
  </section>`;
}

// Federation: connected instances, who follows us, blocked domains
function federationSection(data: Parameters<typeof adminPage>[0]) {
  return html`
  <section id="instanzen" class="admin-section">
    <h2>Verbundene Instanzen</h2>
    <p class="hint">Angebote verbundener Instanzen erscheinen auch auf eurer Karte, mit Link zur anderen Instanz.
      Die andere Instanz entscheidet selbst, ob sie auch eure Angebote zeigt. Mastodon-Nutzende können
      einzelnen Anbietenden (<code>@benutzername@${localHost}</code>) oder der ganzen Instanz
      (<code>@${INSTANCE_USERNAME}@${localHost}</code>) folgen.</p>
    ${data.connectError ? html`<p class="errors">${data.connectError}</p>` : ''}
    ${data.connections.length === 0
      ? html`<p class="meta">Noch keine Instanz verbunden.</p>`
      : html`${searchField('instanzen-liste', data.connections.length, 'Instanz suchen …')}
        <ul class="invite-list" id="instanzen-liste" data-page="${PAGE_SIZE}">${data.connections.map(
          (i) => html`<li><strong>${i.domain}</strong>
            <span class="meta">${i.accepted ? `verbunden · ${i.offers} Angebote` : 'angefragt, wartet auf Antwort'}</span>
            <form method="post" action="/admin/instanzen/${i.actor_id}/trennen" class="inline">
              <button type="submit" class="link danger">Trennen</button>
            </form></li>`,
        )}</ul>`}
    <form method="post" action="/admin/instanzen" class="inline-form">
      <input name="domain" required placeholder="z. B. ernte.dorf-b.de" aria-label="Domain der Instanz">
      <button type="submit">Verbinden</button>
    </form>
    <p class="meta">Diese Instanz folgen: ${data.instanceFollowers.length === 0
      ? 'noch niemand'
      : data.instanceFollowers.map((f) => `${f.domain} (${f.count})`).join(', ')}</p>
    <form method="post" action="/admin/domains" class="offer-form">
      <fieldset>
        <legend>Mit welchen Servern tauscht diese Instanz aus?</legend>
        <label class="check"><input type="radio" name="federation_mode" value="blocklist"
          ${data.settings.federation_mode === 'blocklist' ? 'checked' : ''}> Mit allen außer den gesperrten</label>
        <label class="check"><input type="radio" name="federation_mode" value="allowlist"
          ${data.settings.federation_mode === 'allowlist' ? 'checked' : ''}> Nur mit den erlaubten</label>
      </fieldset>
      <label>Gesperrte Domains (eine pro Zeile)
        <textarea name="blocked_domains" rows="4" maxlength="5000" placeholder="z. B. spam.example">${data.settings.blocked_domains}</textarea>
        <span class="hint">Gilt immer, auch im Modus „Nur mit den erlaubten“. Unterdomains sind mit gemeint.</span>
      </label>
      <label>Erlaubte Domains (eine pro Zeile)
        <textarea name="allowed_domains" rows="4" maxlength="5000" placeholder="z. B. ernte.dorf-b.de">${data.settings.allowed_domains}</textarea>
        <span class="hint">Nur im Modus „Nur mit den erlaubten“ wichtig. Gilt für Instanz-Verbindungen und für Konten, denen eure Nutzenden folgen.</span>
      </label>
      <button type="submit">Speichern</button>
    </form>
  </section>`;
}

// Editing a badge: collapsed below its name
function badgeEditForm(badge: Badge) {
  return html`
  <details class="badge-edit">
    <summary>Bearbeiten</summary>
    <form method="post" action="/admin/auszeichnungen/${badge.id}" class="offer-form" enctype="multipart/form-data">
      <label>Name <input name="name" required minlength="2" maxlength="40" value="${badge.name}"></label>
      <label>Kurze Erklärung <input name="description" maxlength="200" value="${badge.description}"></label>
      <label>Im Kartenfilter anbieten als <input name="filter_group" maxlength="40" value="${badge.filter_group}"></label>
      <label>Link zur offiziellen Seite <input name="url" maxlength="200" value="${badge.url}" placeholder="z. B. www.bioland.de"></label>
      <label>Neues Bild (ersetzt das bisherige) <input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
      ${badge.image_path ? html`<label class="check"><input type="checkbox" name="remove_image"> Bild entfernen</label>` : ''}
      <label class="check"><input type="checkbox" name="needs_check" ${badge.needs_check ? 'checked' : ''}>
        Erst nach Prüfung durch die Moderation zeigen</label>
      <button type="submit">Speichern</button>
    </form>
  </details>`;
}
