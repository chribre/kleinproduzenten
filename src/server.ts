// Startpunkt: führt Datenbank-Migrationen aus und startet den Webserver.
//
// Aufruf: npm start (oder npm run dev beim Entwickeln: startet bei Änderungen neu)

import { serve } from '@hono/node-server';
import { app } from './app.ts';
import { config } from './config.ts';
import { migrate } from './migrate.ts';

await migrate();

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`${config.instanceName} läuft auf http://localhost:${info.port}`);
});
