// HTML für das Adminpanel (/admin): eine Seite mit allen Bereichen untereinander.

import { uploadUrl } from '../uploads.ts';
import { html } from 'hono/html';
import { config } from '../config.ts';
import {
  REGISTRATION_MODES,
  type Account,
  type News,
  type OpenReport,
  type Settings,
} from '../admin/repository.ts';
import type { Badge } from '../badges/repository.ts';

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: config.timeZone });

export function adminPage(data: {
  settings: Settings;
  saved: boolean;
  reports: OpenReport[];
  accounts: Account[];
  invites: { code: string; created_at: Date }[];
  news: News[];
  badges: Badge[];
}) {
  const { settings, saved, reports, accounts, invites, news, badges } = data;
  const pending = accounts.filter((a) => a.status === 'pending');

  return html`
  <h1>Adminpanel</h1>
  <p class="admin-toc">
    <a href="#meldungen">Meldungen (${reports.length})</a> ·
    <a href="#antraege">Anträge (${pending.length})</a> ·
    <a href="#einstellungen">Einstellungen</a> ·
    <a href="#einladungen">Einladungen</a> ·
    <a href="#auszeichnungen">Auszeichnungen</a> ·
    <a href="#neuigkeiten">Neuigkeiten</a> ·
    <a href="#konten">Konten</a>
  </p>

  <section id="meldungen" class="admin-section">
    <h2>Meldungen</h2>
    ${reports.length === 0 ? html`<p class="meta">Keine offenen Meldungen.</p>` : reports.map(reportItem)}
  </section>

  <section id="antraege" class="admin-section">
    <h2>Anträge auf ein Konto</h2>
    ${pending.length === 0
      ? html`<p class="meta">Keine offenen Anträge.</p>`
      : pending.map(
          (a) => html`
          <div class="admin-item">
            <strong>${a.display_name}</strong> <span class="meta">@${a.username} · ${a.email} · ${dateFormat.format(a.created_at)}</span>
            ${a.application_text ? html`<p class="description">${a.application_text}</p>` : ''}
            <div class="admin-actions">
              <form method="post" action="/admin/konten/${a.id}/freigeben"><button type="submit">Freigeben</button></form>
              <form method="post" action="/admin/konten/${a.id}/ablehnen" onsubmit="return confirm('Antrag ablehnen? Das Konto wird gelöscht.')">
                <button type="submit" class="link danger">Ablehnen</button>
              </form>
            </div>
          </div>`,
        )}
  </section>

  <section id="einstellungen" class="admin-section">
    <h2>Einstellungen</h2>
    ${saved ? html`<p class="notice">Gespeichert.</p>` : ''}
    <form method="post" action="/admin/einstellungen" class="offer-form">
      <fieldset>
        <legend>Registrierung</legend>
        ${Object.entries(REGISTRATION_MODES).map(
          ([mode, label]) => html`<label class="check">
            <input type="radio" name="registration_mode" value="${mode}" ${settings.registration_mode === mode ? 'checked' : ''}> ${label}
          </label>`,
        )}
      </fieldset>
      <label>Hausregeln
        <textarea name="house_rules" rows="8" maxlength="10000" placeholder="Was ist hier erlaubt, was nicht?">${settings.house_rules}</textarea>
        <span class="hint">Stehen auf der Seite „Über“. Bei der Registrierung muss man sie bestätigen.</span>
      </label>
      <label>Ausschlussliste (ein Begriff pro Zeile)
        <textarea name="blocked_terms" rows="5" maxlength="5000" placeholder="z. B. Rohmilch&#10;Pilze">${settings.blocked_terms}</textarea>
        <span class="hint">Angebote, deren Titel oder Beschreibung einen dieser Begriffe enthält, werden abgelehnt.</span>
      </label>
      <label>Impressum
        <textarea name="imprint" rows="6" maxlength="5000" placeholder="Name und Anschrift der Betreibenden, Kontakt">${settings.imprint}</textarea>
        <span class="hint">Steht auf der Seite „Über“.</span>
      </label>
      <label>Eigenes CSS (freiwillig)
        <textarea name="custom_css" rows="6" maxlength="20000" spellcheck="false" class="code"
          placeholder=":root { --green: #6a1b9a; }">${settings.custom_css}</textarea>
        <span class="hint">Passt das Aussehen dieser Instanz an und überschreibt die normale Gestaltung.
          Für eine andere Hauptfarbe reicht <code>:root { --green: #6a1b9a; --green-light: #f3e5f5; }</code>.
          Die Farbnamen stehen oben in <code>public/style.css</code>.
          Bitte keine Schriften oder Bilder von fremden Servern einbinden (<code>url(https://…)</code>, <code>@import</code>):
          Diese Seite lädt grundsätzlich nichts von außerhalb.</span>
      </label>
      <button type="submit" class="button">Speichern</button>
    </form>
  </section>

  <section id="einladungen" class="admin-section">
    <h2>Einladungen</h2>
    <p class="hint">Gilt im Modus „Nur mit Einladung“. Jeder Link kann einmal benutzt werden.</p>
    <form method="post" action="/admin/einladungen"><button type="submit">Neuen Einladungslink erzeugen</button></form>
    ${invites.length === 0
      ? html`<p class="meta">Keine offenen Einladungen.</p>`
      : html`<ul class="invite-list">${invites.map(
          (i) => html`<li>
            <code>${config.publicUrl}/registrieren?einladung=${i.code}</code>
            <span class="meta">${dateFormat.format(i.created_at)}</span>
            <form method="post" action="/admin/einladungen/${i.code}/loeschen" class="inline">
              <button type="submit" class="link danger">Löschen</button>
            </form>
          </li>`,
        )}</ul>`}
  </section>

  <section id="auszeichnungen" class="admin-section">
    <h2>Auszeichnungen</h2>
    <p class="hint">Eigenschaften, die Anbietende für ihr Profil oder einzelne Angebote auswählen können,
      z. B. „Öko-zertifiziert“ oder „Naturnaher Garten“. Es ist eine Selbstauskunft; falsche Angaben können gemeldet werden.</p>
    ${badges.length === 0
      ? html`<p class="meta">Noch keine Auszeichnungen.</p>`
      : html`<ul class="invite-list">${badges.map(
          (b) => html`<li>${b.image_path ? html`<img class="badge-logo" src="${uploadUrl(b.image_path)}" alt="">` : ''}<strong>${b.name}</strong>${b.description ? html` <span class="meta">– ${b.description}</span>` : ''}${b.filter_group ? html` <span class="meta">(im Filter als „${b.filter_group}“)</span>` : ''}
            <form method="post" action="/admin/auszeichnungen/${b.id}/loeschen" class="inline"
              onsubmit="return confirm('Auszeichnung löschen? Sie verschwindet auch bei allen Profilen und Angeboten.')">
              <button type="submit" class="link danger">Löschen</button>
            </form></li>`,
        )}</ul>`}
    <form method="post" action="/admin/auszeichnungen" class="offer-form" enctype="multipart/form-data">
      <label>Name <input name="name" required minlength="2" maxlength="40" placeholder="z. B. Naturnaher Garten"></label>
      <label>Kurze Erklärung (freiwillig) <input name="description" maxlength="200" placeholder="z. B. ausgezeichnet von der Aktion „Natur im Garten“"></label>
      <label>Im Kartenfilter anbieten als (freiwillig)
        <input name="filter_group" maxlength="40" placeholder="z. B. Bio"></label>
      <p class="hint">Gleicher Name bei mehreren Auszeichnungen fasst sie im Filter zusammen,
        z. B. „Bioland“ und „Öko-zertifiziert“ beide als „Bio“. Leer lassen, wenn sie nicht im Filter stehen soll.</p>
      <label>Bild, z. B. Logo eines Gütesiegels (freiwillig, JPEG, PNG oder WebP)
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
      <button type="submit" class="button">Hinzufügen</button>
    </form>
  </section>

  <section id="neuigkeiten" class="admin-section">
    <h2>Neuigkeiten</h2>
    <p><a class="button" href="/admin/neuigkeiten/neu">Neuen Beitrag schreiben</a></p>
    ${news.map(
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
    )}
  </section>

  <section id="konten" class="admin-section">
    <h2>Konten (${accounts.length})</h2>
    <table class="accounts">
      <thead><tr><th>Name</th><th>E-Mail</th><th>Status</th><th></th></tr></thead>
      <tbody>
        ${accounts.map(
          (a) => html`<tr class="${a.status === 'blocked' ? 'inactive' : ''}">
            <td><a href="/${a.username}">${a.display_name}</a> <span class="meta">@${a.username}</span></td>
            <td>${a.email}</td>
            <td>${a.is_admin ? 'Admin' : STATUS_LABELS[a.status]}</td>
            <td>${a.is_admin ? '' : accountButton(a)}</td>
          </tr>`,
        )}
      </tbody>
    </table>
  </section>`;
}

const STATUS_LABELS = { active: 'aktiv', pending: 'Antrag offen', blocked: 'gesperrt' };

function accountButton(account: Account) {
  if (account.status === 'blocked') {
    return html`<form method="post" action="/admin/konten/${account.id}/entsperren"><button type="submit" class="link">Entsperren</button></form>`;
  }
  if (account.status === 'pending') return '';
  return html`<form method="post" action="/admin/konten/${account.id}/sperren" onsubmit="return confirm('Konto sperren? Die Angebote werden unsichtbar.')">
    <button type="submit" class="link danger">Sperren</button></form>`;
}

function reportItem(report: OpenReport) {
  return html`
  <div class="admin-item">
    <p>
      ${report.offer_id
        ? html`Angebot <a href="/${report.account_username}/${report.offer_id}">${report.offer_title}</a> von `
        : html`Konto `}
      <a href="/${report.account_username}">${report.account_name}</a>
      <span class="meta">· gemeldet von ${report.reporter_name ?? 'gelöschtem Konto'} am ${dateFormat.format(report.created_at)}</span>
    </p>
    <p class="description">${report.reason}</p>
    <div class="admin-actions">
      ${report.offer_id && !report.offer_hidden
        ? html`<form method="post" action="/admin/meldungen/${report.id}/angebot-ausblenden"><button type="submit">Angebot ausblenden</button></form>`
        : ''}
      ${report.account_status === 'active'
        ? html`<form method="post" action="/admin/meldungen/${report.id}/konto-sperren" onsubmit="return confirm('Konto sperren?')"><button type="submit" class="danger-button">Konto sperren</button></form>`
        : ''}
      <form method="post" action="/admin/meldungen/${report.id}/erledigt"><button type="submit" class="link">Erledigt, nichts tun</button></form>
    </div>
  </div>`;
}
