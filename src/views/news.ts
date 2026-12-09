// HTML für die Neuigkeiten: Übersicht als Kacheln, Artikelseite, Schreibformular (Admins).

import { asset } from './asset.ts';
import { html, raw } from 'hono/html';
import { formatDate } from '../offers/format.ts';
import { firstImage, plainExcerpt, renderMarkdown } from '../news/markdown.ts';
import type { News } from '../admin/repository.ts';

// Übersicht: alle Beiträge untereinander, neueste zuerst
export function newsList(news: News[], isAdmin: boolean) {
  return html`
  <h1>Neuigkeiten</h1>
  ${isAdmin ? html`<p><a class="button" href="/admin/neuigkeiten/neu">Neuen Beitrag schreiben</a></p>` : ''}
  ${news.length === 0
    ? html`<p class="meta">Noch keine Beiträge.</p>`
    : html`<div class="news-list">${news.map(newsCard)}</div>`}`;
}

function newsCard(n: News) {
  const image = firstImage(n.body);
  return html`
  <a class="news-card" href="/neuigkeiten/${n.id}">
    ${image ? html`<img src="${image}" alt="" loading="lazy">` : ''}
    <div>
      <h2>${n.title}</h2>
      <p class="meta">${byline(n)}</p>
      <p>${plainExcerpt(n.body)}</p>
      <span class="more">Weiterlesen →</span>
    </div>
  </a>`;
}

function byline(n: News) {
  return html`${formatDate(n.created_at)}${n.author_name ? html` · ${n.author_name}` : ''}`;
}

// Artikelseite: der ganze Beitrag, Markdown als HTML
export function newsArticle(n: News, isAdmin: boolean) {
  return html`
  <article class="news-article">
    <p><a href="/neuigkeiten">← Alle Neuigkeiten</a></p>
    <h1>${n.title}</h1>
    <p class="meta">${byline(n)}${isAdmin ? html` · <a href="/admin/neuigkeiten/${n.id}">Bearbeiten</a>` : ''}</p>
    <div class="markdown">${raw(renderMarkdown(n.body))}</div>
  </article>`;
}

// Formular zum Schreiben und Bearbeiten (nur Admins)
export function newsForm(options: { action: string; title: string; body: string; id?: number }) {
  return html`
  <h1>${options.id ? 'Beitrag bearbeiten' : 'Neuer Beitrag'}</h1>
  <form method="post" action="${options.action}" class="offer-form news-form">
    <label>Titel <input name="title" required maxlength="200" value="${options.title}"></label>
    <label>Text
      <textarea id="news-body" name="body" rows="18" maxlength="20000">${options.body}</textarea>
      <span class="hint">Formatierung mit Markdown. Das erste Bild im Text erscheint auch auf der Kachel in der Übersicht.</span>
    </label>
    <details class="markdown-help">
      <summary>Markdown-Hilfe</summary>
      <table>
        <tr><td><pre>## Zwischenüberschrift</pre></td><td>Überschrift (### kleiner)</td></tr>
        <tr><td><pre>**fett**  *kursiv*  ~~durchgestrichen~~</pre></td><td>Hervorhebungen</td></tr>
        <tr><td><pre>- Punkt
1. Nummer
- [x] erledigt
- [ ] offen</pre></td><td>Listen und Aufgabenlisten</td></tr>
        <tr><td><pre>[Linktext](https://…)</pre></td><td>Link (fremde Seiten öffnen in neuem Tab)</td></tr>
        <tr><td><pre>[zum Abschnitt](#zwischenueberschrift)</pre></td><td>Sprung zu einer Überschrift (klein, Umlaute als ae/oe/ue, Leerzeichen als -)</td></tr>
        <tr><td><pre>![Beschreibung](/uploads/…)</pre></td><td>Bild – am einfachsten über „Bild einfügen“. Nur Bilder von dieser Seite.</td></tr>
        <tr><td><pre>| Sorte | Preis |
|-------|------:|
| Äpfel | 2 €   |</pre></td><td>Tabelle (Doppelpunkt rechts = rechtsbündig)</td></tr>
        <tr><td><pre>&gt; Zitat</pre></td><td>Zitat</td></tr>
        <tr><td><pre>\`\`\`
Code-Block
\`\`\`</pre></td><td>unformatierter Block, \`so\` im Satz</td></tr>
        <tr><td><pre>---</pre></td><td>Trennlinie</td></tr>
      </table>
    </details>
    <p>
      <label class="button secondary" for="news-image">Bild einfügen …</label>
      <input type="file" id="news-image" accept="image/jpeg,image/png,image/webp" hidden>
      <span class="hint" id="news-image-status">Das Bild wird hochgeladen und an der Cursor-Stelle eingefügt.</span>
    </p>
    <p class="actions">
      <button type="submit" class="button">${options.id ? 'Speichern' : 'Veröffentlichen'}</button>
      ${options.id ? html`<a href="/neuigkeiten/${options.id}">Ansehen</a>` : ''}
      <a href="/admin#neuigkeiten">Abbrechen</a>
    </p>
  </form>
  <script src="${asset('news-editor.js')}"></script>`;
}
