// Verbindung zur Datenbank.
//
// Wir nutzen die Bibliothek "postgres" und schreiben SQL direkt aus.
// So sieht man in jeder Abfrage genau, was in der Datenbank passiert.
// Werte in ${...} werden von der Bibliothek sicher eingesetzt (kein SQL-Injection-Risiko).

import postgres from 'postgres';
import { config } from './config.ts';

export const sql = postgres(config.databaseUrl, {
  // Fehlt ein Wert (undefined), wird in der Datenbank NULL gespeichert.
  transform: { undefined: null },
  // Hinweise der Datenbank (z. B. "existiert schon") nicht in die Ausgabe schreiben
  onnotice: () => {},
});
