// Markdown für Neuigkeiten in sicheres HTML umwandeln.
//
// Markdown ist eine einfache Schreibweise für formatierten Text, z. B.
//   **fett**, *kursiv*, ## Zwischenüberschrift, - Aufzählung, [Link](https://…)
//   ![Bildbeschreibung](/uploads/abc.jpg)   bindet ein Bild ein
//
// "marked" macht aus Markdown HTML. Weil Markdown auch rohes HTML erlaubt,
// räumt "sanitize-html" das Ergebnis danach auf: Nur harmlose Elemente bleiben
// stehen (keine Skripte, keine javascript:-Links, keine eingebetteten Seiten,
// keine Bilder von fremden Servern).

import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

const allowed: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img'],
  allowedAttributes: {
    a: ['href', 'title'],
    img: ['src', 'alt', 'title'],
  },
  allowedSchemes: ['https', 'http', 'mailto'],
  allowProtocolRelative: false,
  // Bilder nur von dieser Seite (hochgeladen unter /uploads/). Fremde Bilder würden
  // beim Lesen von einem anderen Server geladen, das wollen wir nicht.
  exclusiveFilter: (frame) => frame.tag === 'img' && !/^\/(uploads|static)\//.test(frame.attribs['src'] ?? ''),
};

export function renderMarkdown(text: string): string {
  const rawHtml = marked.parse(text, { async: false });
  return sanitizeHtml(rawHtml, allowed);
}

// Vorschau für die Übersicht: der erste Absatz als reiner Text, gekürzt.
// Absätze sind durch Leerzeilen getrennt; reine Bild- und Überschriftszeilen zählen nicht.
export function plainExcerpt(text: string, maxLength = 220): string {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim());
  const first = paragraphs.find((p) => p !== '' && !p.startsWith('#')) ?? '';
  const plain = sanitizeHtml(marked.parse(first, { async: false }), { allowedTags: [], allowedAttributes: {} })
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
