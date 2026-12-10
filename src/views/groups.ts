// HTML of the group page (/gruppen/3) and the groups section on "Meine Seite".

import { html } from 'hono/html';
import type { CurrentUser } from '../auth/sessions.ts';
import type { Group, GroupPost, Member, MyGroup } from '../groups/repository.ts';
import { MAX_POST_LENGTH } from '../groups/repository.ts';
import { formatAge } from '../offers/format.ts';
import { asset } from './asset.ts';
import { badgeList } from './badges.ts';
import { avatar } from './profile.ts';

// Group picture, or the first letter of the name in a circle
export function groupAvatar(group: { name: string; image_path: string | null }) {
  return avatar({ avatar_path: group.image_path, display_name: group.name });
}

export function groupPage(data: {
  group: Group; viewer: CurrentUser; members: Member[]; posts: GroupPost[]; errors: { invite?: string; post?: string; image?: string };
}) {
  const { group, viewer, members, posts, errors } = data;
  const isOwner = group.owner_id === viewer.id;
  return html`
  <section class="group-page">
    <div class="group-head">
      ${groupAvatar(group)}
      <h1>${group.name}</h1>
    </div>
    ${group.description ? html`<p>${group.description}</p>` : ''}
    ${isOwner
      ? html`<details class="group-image-form" ${errors.image ? 'open' : ''}>
          <summary>Gruppenbild ${group.image_path ? 'ändern' : 'hinzufügen'}</summary>
          ${errors.image ? html`<p class="errors">${errors.image}</p>` : ''}
          <form method="post" action="/gruppen/${group.id}/bild" enctype="multipart/form-data" class="offer-form">
            <label>Bild (JPEG, PNG oder WebP, höchstens 5 MB)
              <input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
            ${group.image_path ? html`<label class="check"><input type="checkbox" name="remove"> Bild entfernen</label>` : ''}
            <button type="submit">Speichern</button>
          </form>
        </details>`
      : ''}
    <p class="meta">Gegründet von ${group.owner_name} ·
      <a href="/?gruppe=${group.id}">Angebote der Gruppe auf der Karte</a></p>

    <h2 id="gesuche">Gesuche</h2>
    <p class="hint">Was sucht ihr gerade? Gesuche sieht nur die Gruppe, nach 14 Tagen verschwinden sie.
      Jedes Mitglied kann eines pro Tag schreiben.</p>
    ${errors.post ? html`<p class="errors">${errors.post}</p>` : ''}
    <form method="post" action="/gruppen/${group.id}/gesuche" class="inline-form">
      <input name="body" required maxlength="${MAX_POST_LENGTH}" data-counter="gesuch-zaehler"
        placeholder="z. B. Suche Erdbeeren, wer hat?" aria-label="Gesuch">
      <span class="meta" id="gesuch-zaehler">0/${MAX_POST_LENGTH}</span>
      <button type="submit">Posten</button>
    </form>
    <script src="${asset('char-counter.js')}"></script>
    ${posts.length === 0 ? html`<p class="meta">Gerade keine Gesuche.</p>` : postList(group.id, posts, viewer.id, isOwner)}

    <h2 id="mitglieder">Mitglieder</h2>
    <div class="member-cards">${members.map((m) => memberCard(group, m, isOwner))}</div>
    ${isOwner
      ? html`${errors.invite ? html`<p class="errors">${errors.invite}</p>` : ''}
        <form method="post" action="/gruppen/${group.id}/einladen" class="inline-form">
          <input name="username" required maxlength="40" placeholder="Benutzername, z. B. gartenhof" aria-label="Benutzername">
          <button type="submit">Einladen</button>
        </form>
        <p class="hint">Eingeladene sehen die Einladung auf „Meine Seite“ und müssen zusagen.</p>
        <form method="post" action="/gruppen/${group.id}/loeschen"
          onsubmit="return confirm('Gruppe löschen? Gesuche und Angebote nur für diese Gruppe werden mit gelöscht.')">
          <button type="submit" class="link danger">Gruppe löschen</button>
        </form>`
      : html`<form method="post" action="/gruppen/${group.id}/verlassen"
          onsubmit="return confirm('Gruppe verlassen? Deine Angebote nur für diese Gruppe werden gelöscht.')">
          <button type="submit" class="link danger">Gruppe verlassen</button>
        </form>`}
  </section>`;
}

// A member: picture, name, place and badges (seal logos or pills)
function memberCard(group: Group, m: Member, isOwner: boolean) {
  return html`
  <div class="member-card ${m.accepted ? '' : 'pending'}">
    <a href="/${m.username}">${avatar(m)}</a>
    <div>
      <a href="/${m.username}"><strong>${m.display_name}</strong></a>
      ${m.user_id === group.owner_id ? html`<span class="meta">· gegründet</span>` : ''}
      ${m.place_name ? html`<p class="meta">${m.place_name}</p>` : ''}
      ${m.accepted ? '' : html`<p class="meta">eingeladen, noch nicht zugesagt</p>`}
      ${badgeList(m.badges, true)}
      ${isOwner && m.user_id !== group.owner_id
        ? html`<form method="post" action="/gruppen/${group.id}/entfernen/${m.user_id}" class="inline"
            onsubmit="return confirm('Aus der Gruppe entfernen? Angebote dieser Person nur für die Gruppe werden gelöscht.')">
            <button type="submit" class="link danger">${m.accepted ? 'Entfernen' : 'Einladung zurückziehen'}</button>
          </form>`
        : ''}
    </div>
  </div>`;
}

function postList(groupId: number, posts: GroupPost[], viewerId: number, isOwner: boolean) {
  return html`<ul class="group-posts">
    ${posts.map(
      (p) => html`<li>
        <p>${p.body}</p>
        <span class="meta"><a href="/${p.username}">${p.display_name}</a> · ${formatAge(p.created_at)}</span>
        ${p.user_id === viewerId || isOwner
          ? html`<form method="post" action="/gruppen/${groupId}/gesuche/${p.id}/loeschen" class="inline">
              <button type="submit" class="link danger">Löschen</button>
            </form>`
          : ''}
      </li>`,
    )}
  </ul>`;
}

// "Meine Seite": invitations, own groups, founding a new one
export function groupsSection(groups: MyGroup[]) {
  const invitations = groups.filter((g) => !g.accepted);
  const mine = groups.filter((g) => g.accepted);
  return html`
    <h2 id="gruppen">Gruppen</h2>
    ${invitations.map(
      (g) => html`<div class="warning-box invitation">
        <strong>${g.owner_name} lädt dich in die Gruppe „${g.name}“ ein.</strong>
        ${g.description ? html`<p>${g.description}</p>` : ''}
        <form method="post" action="/gruppen/${g.id}/annehmen" class="inline"><button type="submit">Zusagen</button></form>
        <form method="post" action="/gruppen/${g.id}/verlassen" class="inline"><button type="submit" class="secondary">Ablehnen</button></form>
      </div>`,
    )}
    ${mine.length === 0
      ? html`<p class="meta">In einer Gruppe teilt ihr Angebote nur untereinander und könnt Gesuche posten.</p>`
      : html`<div class="group-cards">${mine.map(
          (g) => html`<div class="group-card">
            <a href="/gruppen/${g.id}">${groupAvatar(g)}</a>
            <div>
              <a href="/gruppen/${g.id}"><strong>${g.name}</strong></a>
              <p class="meta">${g.members} ${g.members === 1 ? 'Mitglied' : 'Mitglieder'} ·
                ${g.offers} ${g.offers === 1 ? 'Angebot' : 'Angebote'}</p>
              <a class="small" href="/?gruppe=${g.id}">Auf der Karte</a>
            </div>
          </div>`,
        )}</div>`}
    <details class="new-group">
      <summary>Neue Gruppe gründen</summary>
      <form method="post" action="/gruppen" class="offer-form">
        <label>Name <input name="name" required minlength="2" maxlength="60" placeholder="z. B. Gartenfreunde Dorf A"></label>
        <label>Beschreibung (freiwillig) <input name="description" maxlength="500"></label>
        <button type="submit">Gründen</button>
      </form>
    </details>`;
}
