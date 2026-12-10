// Turns Markdown of news posts into safe HTML.
//
// Markdown is a simple notation for formatted text, e.g.
//   **bold**, *italic*, ## Heading, - list, [Link](https://…)
//   ![Image description](/uploads/abc.jpg)   embeds an image
//   | Kind | Price |   tables, ~~strikethrough~~, - [x] task lists
//
// "marked" turns Markdown into HTML. Since Markdown also allows raw HTML,
// "sanitize-html" cleans the result afterwards: only harmless elements stay
// (no scripts, no javascript: links, no embedded pages, no images from
// other servers).

import { Marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

// Our Markdown setup: GitHub Flavored Markdown extensions (tables,
// ~~strikethrough~~, task lists "- [x]", bare links).
// Headings also get an anchor, so you can link to them:
//   "## Unsere Äpfel" becomes <h2 id="unsere-aepfel">, linkable as [Äpfel](#unsere-aepfel)
const markdown = new Marked({ gfm: true });
markdown.use({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      return `<h${depth} id="${anchorName(text)}">${text}</h${depth}>\n`;
    },
  },
});

// Anchor name from a heading: lower case, umlauts spelled out, hyphens
export function anchorName(headingHtml: string): string {
  return headingHtml
    .replace(/<[^>]*>/g, '') // strip HTML tags (e.g. <em>)
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/&[a-z0-9#]+;/g, '') // HTML entities like &amp;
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
    // only the checkboxes of task lists
    input: ['type', 'checked', 'disabled'],
  },
  allowedSchemes: ['https', 'http', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    // Links to other sites open in a new tab. "noopener" keeps the other site
    // from accessing ours; "nofollow" tells search engines we do not vouch
    // for the link.
    a: (tagName, attribs) => {
      if (/^https?:\/\//i.test(attribs['href'] ?? '')) {
        return { tagName, attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' } };
      }
      const { target: _t, rel: _r, ...rest } = attribs;
      return { tagName, attribs: rest };
    },
    // Checkboxes are display only, never clickable. Other input fields are
    // renamed to a disallowed element and thus removed.
    input: (tagName, attribs) =>
      attribs['type'] === 'checkbox'
        ? { tagName, attribs: { type: 'checkbox', disabled: '', ...('checked' in attribs ? { checked: '' } : {}) } }
        : { tagName: 'entfernt', attribs: {} },
  },
  // Images only from this site (uploaded to /uploads/). Images from other
  // servers would be loaded while reading, which we do not want.
  exclusiveFilter: (frame) => frame.tag === 'img' && !/^\/(uploads|static)\//.test(frame.attribs['src'] ?? ''),
};

export function renderMarkdown(text: string): string {
  const rawHtml = markdown.parse(text, { async: false });
  return sanitizeHtml(rawHtml, allowed);
}

// Preview for the overview: the first paragraph as plain text, shortened.
// Paragraphs are separated by blank lines; image-only and heading lines do not count.
export function plainExcerpt(text: string, maxLength = 220): string {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim());
  const first = paragraphs.find((p) => p !== '' && !p.startsWith('#')) ?? '';
  const plain = sanitizeHtml(markdown.parse(first, { async: false }), { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > maxLength ? `${plain.slice(0, maxLength).trimEnd()} …` : plain;
}

// URL of the first image in the text: becomes the tile's preview image
export function firstImage(text: string): string | null {
  const match = text.match(/!\[[^\]]*\]\(\s*(\/(?:uploads|static)\/[^)\s]+)/);
  return match ? match[1]! : null;
}

// All uploaded images in the text (file names), so they are deleted with the post
export function uploadedImages(text: string): string[] {
  return [...text.matchAll(/\(\s*\/uploads\/([a-f0-9]+\.(?:jpg|png|webp))/g)].map((m) => m[1]!);
}
