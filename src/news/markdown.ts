// Markdown für Neuigkeiten in sicheres HTML umwandeln.
//
// Markdown ist eine einfache Schreibweise für formatierten Text, z. B.
//   **fett**, *kursiv*, ## Zwischenüberschrift, - Aufzählung, [Link](https://…)
//   ![Bildbeschreibung](/uploads/abc.jpg)   bindet ein Bild ein
//   | Sorte | Preis |   Tabellen, ~~durchgestrichen~~, - [x] Aufgabenlisten
//
// "marked" macht aus Markdown HTML. Weil Markdown auch rohes HTML erlaubt,
// räumt "sanitize-html" das Ergebnis danach auf: Nur harmlose Elemente bleiben
// stehen (keine Skripte, keine javascript:-Links, keine eingebetteten Seiten,
// keine Bilder von fremden Servern).

import { Marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

// Eigene Markdown-Einstellung: Erweiterungen von "GitHub Flavored Markdown"
// (Tabellen, ~~durchgestrichen~~, Aufgabenlisten "- [x]", Links ohne Klammern).
// Zusätzlich bekommen Überschriften einen Anker, damit man direkt hinspringen kann:
//   "## Unsere Äpfel" wird zu <h2 id="unsere-aepfel">, verlinkbar mit [Äpfel](#unsere-aepfel)
const markdown = new Marked({ gfm: true });
markdown.use({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      return `<h${depth} id="${anchorName(text)}">${text}</h${depth}>\n`;
    },
  },
});

// Aus einer Überschrift einen Ankernamen machen: klein, Umlaute ausgeschrieben, Bindestriche
export function anchorName(headingHtml: string): string {
  return headingHtml
    .replace(/<[^>]*>/g, '') // HTML-Reste (z. B. <em>) weg
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/&[a-z0-9#]+;/g, '') // HTML-Zeichen wie &amp;
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const allowed: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'del', 'input'],
  allowedAttributes: {
    a: ['href', 'title', 'rel', 'target'],
    img: ['src', 'alt', 'title'],
    h1: ['id'], h2: ['id'], h3: ['id'], h4: ['id'], h5: ['id'], h6: ['id'],
    th: ['align'],
    td: ['align'],
    // nur die Häkchen-Kästchen der Aufgabenlisten
    input: ['type', 'checked', 'disabled'],
  },
  allowedSchemes: ['https', 'http', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    // Links auf andere Seiten öffnen in einem neuen Tab. "noopener" verhindert,
    // dass die fremde Seite auf unsere zugreifen kann; "nofollow" sagt Suchmaschinen,
    // dass wir für den Link nicht bürgen.
    a: (tagName, attribs) => {
      if (/^https?:\/\//i.test(attribs['href'] ?? '')) {
        return { tagName, attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' } };
      }
      const { target: _t, rel: _r, ...rest } = attribs;
      return { tagName, attribs: rest };
    },
    // Kästchen sind immer nur Anzeige, nie anklickbar. Andere Eingabefelder
    // werden in ein nicht erlaubtes Element umbenannt und fallen damit weg.
    input: (tagName, attribs) =>
      attribs['type'] === 'checkbox'
        ? { tagName, attribs: { type: 'checkbox', disabled: '', ...('checked' in attribs ? { checked: '' } : {}) } }
        : { tagName: 'entfernt', attribs: {} },
  },
  // Bilder nur von dieser Seite (hochgeladen unter /uploads/). Fremde Bilder würden
  // beim Lesen von einem anderen Server geladen, das wollen wir nicht.
  exclusiveFilter: (frame) => frame.tag === 'img' && !/^\/(uploads|static)\//.test(frame.attribs['src'] ?? ''),
};

export function renderMarkdown(text: string): string {
  const rawHtml = markdown.parse(text, { async: false });
  return sanitizeHtml(rawHtml, allowed);
}

// Vorschau für die Übersicht: der erste Absatz als reiner Text, gekürzt.
// Absätze sind durch Leerzeilen getrennt; reine Bild- und Überschriftszeilen zählen nicht.
export function plainExcerpt(text: string, maxLength = 220): string {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim());
  const first = paragraphs.find((p) => p !== '' && !p.startsWith('#')) ?? '';
  const plain = sanitizeHtml(markdown.parse(first, { async: false }), { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > maxLength ? `${plain.slice(0, maxLength).trimEnd()} …` : plain;
}

// Adresse des ersten Bildes im Text: wird zum Vorschaubild der Kachel
export function firstImage(text: string): string | null {
  const match = text.match(/!\[[^\]]*\]\(\s*(\/(?:uploads|static)\/[^)\s]+)/);
  return match ? match[1]! : null;
}

// Alle hochgeladenen Bilder im Text (Dateinamen), damit sie beim Löschen mit verschwinden
export function uploadedImages(text: string): string[] {
  return [...text.matchAll(/\(\s*\/uploads\/([a-f0-9]+\.(?:jpg|png|webp))/g)].map((m) => m[1]!);
}
