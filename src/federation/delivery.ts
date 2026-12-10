// Delivering activities to other servers, with retries.
//
// Activities are not sent right away but stored in the table deliveries.
// A small loop (startDeliveryWorker, started in server.ts) sends them every
// few seconds. If a server is down, we try again later with growing pauses:
// 1 minute, 5 minutes, 30 minutes, 2 hours, 12 hours, then give up.

import { sql } from '../db.ts';
import { instanceKeys, userKeys } from './keys.ts';
import { postActivity } from './http.ts';
import { ap, keyId } from './urls.ts';

const RETRY_MINUTES = [1, 5, 30, 120, 720];

// Queue one activity for several inboxes. userId: signing account, null = instance
export async function enqueue(userId: number | null, activity: Record<string, unknown>, inboxes: string[]): Promise<void> {
  const body = JSON.stringify(activity);
  for (const inbox of new Set(inboxes)) {
    await sql`INSERT INTO deliveries (inbox, user_id, body) VALUES (${inbox}, ${userId}, ${body})`;
  }
}

async function signingKey(userId: number | null) {
  if (userId === null) return { id: keyId(ap.instance), privateKey: (await instanceKeys()).privateKey };
  const [user] = await sql<{ username: string }[]>`SELECT username FROM users WHERE id = ${userId}`;
  return { id: keyId(ap.user(user!.username)), privateKey: (await userKeys(userId)).privateKey };
}

// Sends all due deliveries once. Returns how many were handled.
export async function processDeliveries(): Promise<number> {
  const due = await sql<{ id: number; inbox: string; user_id: number | null; body: string; attempts: number }[]>`
    SELECT id, inbox, user_id, body, attempts FROM deliveries
    WHERE next_try_at <= now() ORDER BY id LIMIT 20
  `;
  for (const delivery of due) {
    const status = await postActivity(delivery.inbox, delivery.body, await signingKey(delivery.user_id));
    const done = (status >= 200 && status < 300) || [400, 401, 403, 404, 410, 422].includes(status);
    if (done || delivery.attempts >= RETRY_MINUTES.length) {
      // Delivered, or the other side refuses for good, or we gave up
      await sql`DELETE FROM deliveries WHERE id = ${delivery.id}`;
    } else {
      const minutes = RETRY_MINUTES[delivery.attempts]!;
      await sql`
        UPDATE deliveries SET attempts = attempts + 1, next_try_at = now() + make_interval(mins => ${minutes})
        WHERE id = ${delivery.id}
      `;
    }
  }
  return due.length;
}

// Runs processDeliveries every 5 seconds (one run at a time)
export function startDeliveryWorker(): void {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await processDeliveries();
    } catch (error) {
      console.error('Zustellung fehlgeschlagen:', error);
    } finally {
      running = false;
    }
  }, 5000);
}
