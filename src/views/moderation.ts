// HTML of the moderation page (/moderation): for moderators and admins.
//
// Sections: reports, applications, badge verification, warnings, accounts.
// Settings, creating badges and news stay in the instance settings (/admin).

import { html } from 'hono/html';
import { asset } from './asset.ts';
import { PAGE_SIZE, searchField } from './paged.ts';
import { config } from '../config.ts';
import type { Account, OpenReport } from '../admin/repository.ts';
import { WARNING_REASONS, type BadgeClaim, type Warning } from '../moderation/repository.ts';

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: config.timeZone });

export function moderationPage(data: {
  isAdmin: boolean; // admins see a link to the instance settings and may block moderators
  reports: OpenReport[];
  accounts: Account[];
  claims: BadgeClaim[];
  warnings: Warning[];
  sent: boolean; // was a warning just sent?
}) {
  const { isAdmin, reports, accounts, claims, warnings, sent } = data;
  const pending = accounts.filter((a) => a.status === 'pending');
  const unchecked = claims.filter((c) => !c.verified).length;
  // All active accounts except admins and moderators can be warned
  const warnable = accounts.filter((a) => a.status === 'active' && !a.is_admin && !a.is_moderator);

  return html`
  <h1>Moderation</h1>
  <p class="admin-toc">
    <a href="#meldungen">Meldungen (${reports.length})</a> ·
    <a href="#antraege">Anträge (${pending.length})</a> ·
    <a href="#pruefen">Auszeichnungen prüfen (${unchecked})</a> ·
    <a href="#warnungen">Warnungen</a> ·
    <a href="#konten">Konten</a>
    ${isAdmin ? html` · <a href="/admin">Instanz-Einstellungen</a>` : ''}
  </p>

  <section id="meldungen" class="admin-section">
    <h2>Meldungen</h2>
    ${reports.length === 0
      ? html`<p class="meta">Keine offenen Meldungen.</p>`
      : html`${searchField('meldungen-liste', reports.length, 'Meldungen durchsuchen …')}
        <div id="meldungen-liste" data-page="${PAGE_SIZE}">${reports.map(reportItem)}</div>`}
  </section>

  <section id="antraege" class="admin-section">
    <h2>Anträge auf ein Konto</h2>
    ${pending.length === 0
      ? html`<p class="meta">Keine offenen Anträge.</p>`
      : html`${searchField('antraege-liste', pending.length, 'Anträge durchsuchen …')}
        <div id="antraege-liste" data-page="${PAGE_SIZE}">${pending.map(
          (a) => html`
          <div class="admin-item">
            <strong>${a.display_name}</strong> <span class="meta">@${a.username} · ${a.email} · ${dateFormat.format(a.created_at)}</span>
            ${a.application_text ? html`<p class="description">${a.application_text}</p>` : ''}
            <div class="admin-actions">
              <form method="post" action="/moderation/konten/${a.id}/freigeben"><button type="submit">Freigeben</button></form>
              <form method="post" action="/moderation/konten/${a.id}/ablehnen" onsubmit="return confirm('Antrag ablehnen? Das Konto wird gelöscht.')">
                <button type="submit" class="link danger">Ablehnen</button>
              </form>
            </div>
          </div>`,
        )}</div>`}
  </section>

  <section id="pruefen" class="admin-section">
    <h2>Auszeichnungen prüfen</h2>
    <p class="hint">Hier stehen nur geschützte Siegel (z. B. Bio), die Admins als „erst nach Prüfung sichtbar“ angelegt haben.
      Sie erscheinen erst nach eurer Bestätigung irgendwo und bekommen dann ein ✓. Alle anderen Auszeichnungen
      (z. B. „Versand möglich“) sind Selbstauskunft und gelten ohne Prüfung. Ändert jemand seine Auszeichnungen, bleiben
      die geprüften erhalten; neu ausgewählte sind wieder ungeprüft. Zurücknehmen können nur Admins.</p>
    ${claims.length === 0
      ? html`<p class="meta">Noch niemand hat ein geschütztes Siegel ausgewählt.</p>`
      : html`${searchField('pruef-tabelle', claims.length, 'Anbieter oder Auszeichnung suchen …')}
        <table class="accounts" id="pruef-tabelle" data-page="${PAGE_SIZE}">
          <thead><tr><th>Anbieter</th><th>Auszeichnung</th><th>Status</th><th></th></tr></thead>
          <tbody>${claims.map(
            (c) => html`<tr>
              <td><a href="/${c.username}">${c.display_name}</a></td>
              <td>${c.badge_name}</td>
              <td>${c.verified ? 'geprüft ✓' : html`<strong>wartet auf Prüfung</strong> <span class="meta">(noch unsichtbar)</span>`}</td>
              <td>${c.verified && !isAdmin
                ? ''
                : html`<form method="post" action="/moderation/pruefen/${c.user_id}/${c.badge_id}/${c.verified ? 'zuruecknehmen' : 'bestaetigen'}">
                    <button type="submit" class="link">${c.verified ? 'Zurücknehmen' : 'Bestätigen'}</button>
                  </form>`}</td>
            </tr>`,
          )}</tbody>
        </table>`}
  </section>

  <section id="warnungen" class="admin-section">
    <h2>Warnungen</h2>
    <p class="hint">Die Person sieht die Warnung oben auf „Meine Seite“, bis sie „Verstanden“ drückt.
      Für wiederholte oder schwere Verstöße gibt es weiterhin das Sperren unter „Konten“.</p>
    ${sent ? html`<p class="notice">Warnung verschickt.</p>` : ''}
    <form method="post" action="/moderation/warnungen" class="offer-form">
      <label>An (Name oder @benutzername tippen, dann aus der Liste wählen)
        <input name="account" list="warnbare-konten" required autocomplete="off" placeholder="z. B. Familie Krause">
        <datalist id="warnbare-konten">
          ${warnable.map((a) => html`<option value="@${a.username}">${a.display_name}</option>`)}
        </datalist>
      </label>
      <label>Grund
        <select name="reason">
          ${Object.entries(WARNING_REASONS).map(([key, label]) => html`<option value="${key}">${label}</option>`)}
        </select>
      </label>
      <label>Nachricht (freiwillig, bei „Sonstiges“ nötig)
        <textarea name="message" rows="3" maxlength="1000" placeholder="z. B. Rohmilch darf hier laut Hausregeln nicht angeboten werden."></textarea>
      </label>
      <button type="submit" class="button">Warnung schicken</button>
    </form>
    <h3>Verlauf</h3>
    ${warnings.length === 0
      ? html`<p class="meta">Noch keine Warnungen.</p>`
      : html`${searchField('warnungen-liste', warnings.length, 'Warnungen durchsuchen …')}
        <div id="warnungen-liste" data-page="${PAGE_SIZE}">${warnings.map(
          (w) => html`<div class="admin-item">
            <strong><a href="/${w.username}">${w.user_name}</a></strong>: ${WARNING_REASONS[w.reason]}
            <span class="meta">· ${dateFormat.format(w.created_at)} von ${w.moderator_name ?? 'gelöschtem Konto'}
              · ${w.read_at ? 'gelesen' : 'noch nicht gelesen'}</span>
            ${w.message ? html`<p class="description">${w.message}</p>` : ''}
          </div>`,
        )}</div>`}
  </section>

  <section id="konten" class="admin-section">
    <h2>Konten (${accounts.length})</h2>
    ${searchField('konten-tabelle', accounts.length, 'Name, @benutzername oder E-Mail suchen …')}
    <table class="accounts" id="konten-tabelle" data-page="${PAGE_SIZE}">
      <thead><tr><th>Name</th><th>E-Mail</th><th>Rolle / Status</th><th></th></tr></thead>
      <tbody>
        ${accounts.map(
          (a) => html`<tr class="${a.status === 'blocked' ? 'inactive' : ''}">
            <td><a href="/${a.username}">${a.display_name}</a> <span class="meta">@${a.username}${a.account_type === 'gewerblich' ? ' · gewerblich' : ''}</span></td>
            <td>${a.email}</td>
            <td>${roleLabel(a)}</td>
            <td>${a.is_admin || (a.is_moderator && !isAdmin) ? '' : accountButton(a)}</td>
          </tr>`,
        )}
      </tbody>
    </table>
  </section>
  <script src="${asset('table-filter.js')}"></script>`;
}

const STATUS_LABELS = { active: 'aktiv', pending: 'Antrag offen', blocked: 'gesperrt' };

function roleLabel(account: Account) {
  if (account.is_admin) return 'Admin';
  if (account.is_moderator) return `Moderation (${STATUS_LABELS[account.status]})`;
  return STATUS_LABELS[account.status];
}

function accountButton(account: Account) {
  if (account.status === 'blocked') {
    return html`<form method="post" action="/moderation/konten/${account.id}/entsperren"><button type="submit" class="link">Entsperren</button></form>`;
  }
  if (account.status === 'pending') return '';
  return html`<form method="post" action="/moderation/konten/${account.id}/sperren" onsubmit="return confirm('Konto sperren? Die Angebote werden unsichtbar.')">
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
        ? html`<form method="post" action="/moderation/meldungen/${report.id}/angebot-ausblenden"><button type="submit">Angebot ausblenden</button></form>`
        : ''}
      ${report.account_status === 'active'
        ? html`<form method="post" action="/moderation/meldungen/${report.id}/konto-sperren" onsubmit="return confirm('Konto sperren?')"><button type="submit" class="danger-button">Konto sperren</button></form>`
        : ''}
      <form method="post" action="/moderation/meldungen/${report.id}/erledigt"><button type="submit" class="link">Erledigt, nichts tun</button></form>
      <a href="#warnungen">Stattdessen warnen</a>
    </div>
  </div>`;
}
