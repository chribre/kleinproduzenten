// Database connection.
//
// We use the "postgres" library and write plain SQL, so every query shows
// exactly what happens in the database. Values inside ${...} are passed as
// parameters by the library (no SQL injection).

import postgres from 'postgres';
import { config } from './config.ts';

export const sql = postgres(config.databaseUrl, {
  // Store undefined values as NULL
  transform: { undefined: null },
  // Do not print database notices (e.g. "already exists")
  onnotice: () => {},
});
