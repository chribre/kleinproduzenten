// Telling other servers about changes on this instance.
//
// Called from the routes whenever an offer or a news post changes:
//   new offer       Create from the account to its followers,
//                   Announce ("boost") from the instance to the instance's followers
//   changed offer   Update to both groups of followers
//   offer gone      Delete (taken, hidden, deleted, account blocked)
//   news            Create/Update/Delete from the instance to its followers
// Delivery happens in the background (delivery.ts).

import { sql } from '../db.ts';
import { getOffer } from '../offers/repository.ts';
import { getNews } from '../admin/repository.ts';
import { enqueue } from './delivery.ts';
import { activity, newsArticle, offerNote, PUBLIC } from './objects.ts';
import { ap } from './urls.ts';

// Inboxes of remote followers of an account (userId) and/or of the instance (null).
// Servers with a shared inbox get each activity only once.
async function followerInboxes(options: { userId?: number; instance: boolean }): Promise<string[]> {
  const rows = await sql<{ inbox: string }[]>`
    SELECT DISTINCT COALESCE(remote_actors.shared_inbox, remote_actors.inbox) AS inbox
    FROM remote_followers JOIN remote_actors ON remote_actors.id = remote_followers.actor_id
    WHERE remote_followers.user_id = ${options.userId ?? -1}
       OR (${options.instance} AND remote_followers.user_id IS NULL)
  `;
  return rows.map((row) => row.inbox);
}

// New or changed offer. An offer that is no longer visible is deleted remotely.
export async function publishOffer(offerId: number, isNew: boolean): Promise<void> {
  const offer = await getOffer(offerId);
  if (!offer) return;
  // Group-only offers never leave this instance (Delete in case it was public before)
  if (offer.group_id !== null) return isNew ? undefined : unpublishOffer(offer);
  if (!offer.is_active) return unpublishOffer(offer);

  const note = offerNote(offer);
  const author = ap.user(offer.username);
  const addressing = { to: [PUBLIC], cc: [ap.userFollowers(offer.username)] };
  if (isNew) {
    await enqueue(offer.user_id, activity('Create', author, note, addressing), await followerInboxes({ userId: offer.user_id, instance: false }));
    const boost = activity('Announce', ap.instance, note, { to: [PUBLIC], cc: [ap.instanceFollowers] });
    await enqueue(null, boost, await followerInboxes({ instance: true }));
  } else {
    await enqueue(offer.user_id, activity('Update', author, note, addressing), await followerInboxes({ userId: offer.user_id, instance: true }));
  }
}

export async function unpublishOffer(offer: { id: number; user_id: number; username: string }): Promise<void> {
  const tombstone = { id: ap.offer(offer.id), type: 'Tombstone' };
  const remove = activity('Delete', ap.user(offer.username), tombstone, { to: [PUBLIC] });
  await enqueue(offer.user_id, remove, await followerInboxes({ userId: offer.user_id, instance: true }));
}

// All visible offers of an account (e.g. when it is blocked)
export async function unpublishAllOffers(userId: number): Promise<void> {
  const offers = await sql<{ id: number; user_id: number; username: string }[]>`
    SELECT offers.id, offers.user_id, users.username FROM offers JOIN users ON users.id = offers.user_id
    WHERE offers.user_id = ${userId} AND offers.status = 'active' AND offers.ends_at > now()
  `;
  for (const offer of offers) await unpublishOffer(offer);
}

export async function publishNews(newsId: number, isNew: boolean): Promise<void> {
  const news = await getNews(newsId);
  if (!news) return;
  const update = activity(isNew ? 'Create' : 'Update', ap.instance, newsArticle(news), { to: [PUBLIC], cc: [ap.instanceFollowers] });
  await enqueue(null, update, await followerInboxes({ instance: true }));
}

export async function unpublishNews(newsId: number): Promise<void> {
  const remove = activity('Delete', ap.instance, { id: ap.news(newsId), type: 'Tombstone' }, { to: [PUBLIC] });
  await enqueue(null, remove, await followerInboxes({ instance: true }));
}
