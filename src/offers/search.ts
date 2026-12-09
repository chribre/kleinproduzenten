// Hilfen für die Suche. Gleiche Umwandlung wie die Datenbank-Funktion suchform()
// in migrations/008_suche.sql: klein, ä/ae -> a, ö/oe -> o, ü/ue -> u, ß -> ss.

import { categories } from './categories.ts';

export function searchForm(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('ae', 'a').replaceAll('oe', 'o').replaceAll('ue', 'u')
    .replaceAll('ä', 'a').replaceAll('ö', 'o').replaceAll('ü', 'u')
    .replaceAll('ß', 'ss');
}

// Kategorien, deren Name zum Suchbegriff passt (z. B. „gemu“ -> Gemüse)
export function categoriesMatching(search: string): string[] {
  const term = searchForm(search);
  return categories.filter((c) => searchForm(c.label).includes(term)).map((c) => c.key);
}

// Suchbegriff für LIKE: %, _ und \ sollen als normale Zeichen gelten
export function likePattern(text: string): string {
  return '%' + text.replace(/[\\%_]/g, (char) => '\\' + char) + '%';
}
