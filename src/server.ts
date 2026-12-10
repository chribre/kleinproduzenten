// Entry point: runs pending database migrations, then starts the web server.
//
// Run with `npm start` (or `npm run dev`, which restarts on file changes).

import { serve } from '@hono/node-server';
import { app } from './app.ts';
import { config } from './config.ts';
import { migrate } from './migrate.ts';
import { startDeliveryWorker } from './federation/delivery.ts';

await migrate();
// Sends queued ActivityPub activities in the background
startDeliveryWorker();

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`${config.instanceName} running on http://localhost:${info.port}`);
});
