// Search helpers. Same normalisation as the database function suchform()
// in migrations/001_schema.sql: lower case, ä/ae -> a, ö/oe -> o, ü/ue -> u, ß -> ss.

import { categories } from './categories.ts';

export function searchForm(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('ae', 'a').replaceAll('oe', 'o').replaceAll('ue', 'u')
    .replaceAll('ä', 'a').replaceAll('ö', 'o').replaceAll('ü', 'u')
    .replaceAll('ß', 'ss');
}

// Categories whose name matches the search term (e.g. "gemu" -> Gemüse)
export function categoriesMatching(search: string): string[] {
  const term = searchForm(search);
  return categories.filter((c) => searchForm(c.label).includes(term)).map((c) => c.key);
}

// Search term for LIKE: %, _ and \ are treated as plain characters
export function likePattern(text: string): string {
  return '%' + text.replace(/[\\%_]/g, (char) => '\\' + char) + '%';
}
