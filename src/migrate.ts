// Runs all pending migrations from the migrations/ folder.
//
// Run with `npm run migrate`.
//
// Each migration is an SQL file. The table schema_migrations records which
// ones have run. Files run in alphabetical order, hence the 001_, 002_, …
// prefixes.

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from './db.ts';

const folder = join(import.meta.dirname, '..', 'migrations');

export async function migrate(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name   TEXT PRIMARY KEY,
      run_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  const done = await sql<{ name: string }[]>`SELECT name FROM schema_migrations`;
  const doneNames = new Set(done.map((row) => row.name));

  // Before the first release all migrations were merged into 001_schema.sql.
  // A database created with the old files cannot be upgraded: recreate it.
  if (doneNames.has('001_grundgeruest.sql')) {
    throw new Error('Die Datenbank stammt aus einer Testversion vor 001_schema.sql. Bitte neu anlegen (siehe docs/installation.md).');
  }

  const files = (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (doneNames.has(file)) continue;

    console.log(`Migration läuft: ${file}`);
    const content = await readFile(join(folder, file), 'utf8');

    // One transaction per file: either the whole file applies or nothing does.
    await sql.begin(async (tx) => {
      await tx.unsafe(content);
      await tx`INSERT INTO schema_migrations (name) VALUES (${file})`;
    });
  }
}

// When started directly (npm run migrate): migrate and exit.
if (import.meta.filename === process.argv[1]) {
  await migrate();
  console.log('Migrationen fertig.');
  await sql.end();
}
