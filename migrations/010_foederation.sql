-- Federation: pictures of remote offers and messages across instances.

-- Photo of an offer from another instance, loaded by the browser directly
-- from that instance (see docs/foederation.md). Empty = no photo.
ALTER TABLE remote_offers ADD COLUMN image_url TEXT NOT NULL DEFAULT '';

-- A conversation may have one person on another server (remote_actor_id).
-- That person takes the place of the provider or the requester, whose
-- column is then empty. Messages from them have no sender_id.
ALTER TABLE conversations
  ALTER COLUMN provider_id DROP NOT NULL,
  ALTER COLUMN requester_id DROP NOT NULL,
  ADD COLUMN remote_actor_id INTEGER REFERENCES remote_actors(id) ON DELETE CASCADE,
  ADD COLUMN remote_offer_ap_id TEXT, -- offer on the other server the request is about
  ADD CONSTRAINT conversations_one_remote CHECK (
    num_nulls(provider_id, requester_id) = CASE WHEN remote_actor_id IS NULL THEN 0 ELSE 1 END
  );

-- At most one conversation per remote offer and local requester,
-- per local offer and remote requester, and one general one per pair
CREATE UNIQUE INDEX conversations_remote_offer_idx ON conversations (remote_offer_ap_id, requester_id)
  WHERE remote_offer_ap_id IS NOT NULL;
CREATE UNIQUE INDEX conversations_remote_requester_idx ON conversations (offer_id, remote_actor_id)
  WHERE requester_id IS NULL AND NOT is_general;
CREATE UNIQUE INDEX conversations_remote_general_idx ON conversations (provider_id, remote_actor_id)
  WHERE requester_id IS NULL AND is_general;

ALTER TABLE messages ALTER COLUMN sender_id DROP NOT NULL; -- NULL = the remote person
