// Products: database access (see migrations/004_produkte.sql).
//
// A product has a name, other names (synonyms), a category and the months
// it is in season. Offers can refer to a product; the title stays free text.

import { sql } from '../db.ts';

export type Product = { id: number; name: string; synonyms: string; category: string; months: number[] };
export type ProductInput = Omit<Product, 'id'>;

export async function listProducts(): Promise<Product[]> {
  return sql<Product[]>`SELECT id, name, synonyms, category, months FROM products ORDER BY name`;
}

export async function getProduct(id: number): Promise<Product | undefined> {
  const [product] = await sql<Product[]>`SELECT id, name, synonyms, category, months FROM products WHERE id = ${id}`;
  return product;
}

// The product a title starts with: its name or one of its synonyms
// (ignoring case and umlaut spelling), maybe with a plural ending, then the
// word ends. The longest match wins:
//   "Möhren vom Feld" -> Möhre, "Kohlrabi" -> Kohlrabi (not Kohl),
//   "Apfelsaft" -> nothing (not Apfel).
// public/product-pick.js does the same in the browser.
export async function matchProduct(title: string): Promise<Product | undefined> {
  const [product] = await sql<Product[]>`
    SELECT id, name, synonyms, category, months
    FROM products, unnest(array_append(string_to_array(synonyms, ','), name)) AS word
    WHERE trim(word) <> ''
      AND suchform(${title.trim()}) ~ ('^' || regexp_replace(suchform(trim(word)), '[^a-z0-9 ]', '.', 'g') || '(e|n|s|en|es|er)?([^a-z]|$)')
    ORDER BY length(trim(word)) DESC
    LIMIT 1
  `;
  return product;
}

export async function createProduct(input: ProductInput): Promise<string | null> {
  const rows = await sql`
    INSERT INTO products (name, synonyms, category, months)
    VALUES (${input.name}, ${input.synonyms}, ${input.category}, ${input.months}::smallint[])
    ON CONFLICT (name) DO NOTHING RETURNING 1
  `;
  return rows.length > 0 ? null : `„${input.name}“ gibt es schon.`;
}

export async function updateProduct(id: number, input: ProductInput): Promise<string | null> {
  try {
    await sql`
      UPDATE products SET name = ${input.name}, synonyms = ${input.synonyms},
        category = ${input.category}, months = ${input.months}::smallint[]
      WHERE id = ${id}
    `;
    return null;
  } catch {
    return `„${input.name}“ gibt es schon.`;
  }
}

// Offers keep their title; they only lose the season bar (ON DELETE SET NULL)
export async function deleteProduct(id: number): Promise<void> {
  await sql`DELETE FROM products WHERE id = ${id}`;
}

// Form fields -> product, or a list of errors
export function parseProductForm(form: Record<string, string | string[]>, isCategory: (key: string) => boolean) {
  const text = (name: string) => String(form[name] ?? '').trim();
  const name = text('name').slice(0, 60);
  const category = text('category');
  const months = [form['month'] ?? []].flat().map(Number).filter((m) => m >= 1 && m <= 12);
  const errors: string[] = [];
  if (name.length < 2) errors.push('Bitte einen Namen angeben.');
  if (!isCategory(category)) errors.push('Bitte eine Kategorie wählen.');
  const synonyms = text('synonyms').split(',').map((s) => s.trim()).filter(Boolean).join(', ').slice(0, 300);
  return { errors, value: { name, synonyms, category, months: [...new Set(months)].sort((a, b) => a - b) } };
}
