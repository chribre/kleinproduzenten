// Tests für das Markdown der Neuigkeiten: erweiterte Formatierung und Sicherheit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, anchorName } from '../src/news/markdown.ts';

test('Tabellen, Durchstreichen, Aufgabenlisten und Zitate', () => {
  const out = renderMarkdown('| A | B |\n|:--|--:|\n| 1 | 2 |\n\n~~alt~~\n\n- [x] fertig\n- [ ] offen\n\n> Zitat');
  assert.match(out, /<table>/);
  assert.match(out, /<td align="right">2<\/td>/);
  assert.match(out, /<del>alt<\/del>/);
  assert.match(out, /<input type="checkbox" disabled checked \/> fertig/);
  assert.match(out, /<blockquote>/);
});

test('Überschriften bekommen einen Anker', () => {
  assert.equal(anchorName('Unsere <em>Äpfel</em> &amp; Birnen'), 'unsere-aepfel-birnen');
  assert.match(renderMarkdown('## Große Ernte'), /<h2 id="grosse-ernte">/);
});

test('fremde Links öffnen sicher, fremde Bilder und Skripte fallen weg', () => {
  const out = renderMarkdown(
    '[a](https://example.org) [b](/ueber) ![x](https://fremd.example/x.png) ![y](/uploads/a.jpg)\n\n' +
      '<script>alert(1)</script> [c](javascript:alert(1)) <input type="text" onclick="x">',
  );
  assert.match(out, /href="https:\/\/example.org" target="_blank" rel="noopener noreferrer nofollow"/);
  assert.match(out, /<a href="\/ueber">b<\/a>/);
  assert.doesNotMatch(out, /fremd\.example/);
  assert.match(out, /src="\/uploads\/a.jpg"/);
  assert.doesNotMatch(out, /<script|href="javascript|onclick|<input/);
});
