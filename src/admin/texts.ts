// Default texts of every instance. They live as files in texte/, so every
// change is tracked in git. Admins may replace them under /admin; the
// database then holds their version. An empty field means: use the default,
// so an improved default reaches every instance that kept it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = join(import.meta.dirname, '..', '..', 'texte');
const read = (file: string) => readFileSync(join(folder, file), 'utf8').trim();

export const DEFAULT_TEXTS = {
  about_text: read('ueber.txt'),
  house_rules: read('hausregeln.txt'),
};
type TextField = keyof typeof DEFAULT_TEXTS;

// Text to show: the instance's own version, otherwise the default
export function withDefault(field: TextField, stored: string): string {
  return stored.trim() || DEFAULT_TEXTS[field];
}

// Text to store: empty when it equals the default (or was cleared)
export function storedText(field: TextField, text: string): string {
  return text.trim() === DEFAULT_TEXTS[field] ? '' : text.trim();
}
