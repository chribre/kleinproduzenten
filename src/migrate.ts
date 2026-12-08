// Führt alle noch nicht ausgeführten Migrationen aus dem Ordner migrations/ aus.
//
// Aufruf: npm run migrate
//
// Jede Migration ist eine SQL-Datei. Welche schon gelaufen sind, merkt sich
// die Tabelle schema_migrations. Die Dateien laufen in alphabetischer
// Reihenfolge, deshalb beginnen ihre Namen mit 001_, 002_, …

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

  const files = (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (doneNames.has(file)) continue;

    console.log(`Migration läuft: ${file}`);
    const content = await readFile(join(folder, file), 'utf8');

    // Alles in einer Transaktion: entweder klappt die ganze Datei oder nichts.
    await sql.begin(async (tx) => {
      await tx.unsafe(content);
      await tx`INSERT INTO schema_migrations (name) VALUES (${file})`;
    });
  }
}

// Wenn die Datei direkt gestartet wird (npm run migrate), Migrationen ausführen und beenden.
if (import.meta.filename === process.argv[1]) {
  await migrate();
  console.log('Migrationen fertig.');
  await sql.end();
}
