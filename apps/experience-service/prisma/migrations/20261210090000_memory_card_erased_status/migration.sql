-- DATA-01 (WP-C3, Leader decision 09/12/2026): a memory card whose contents were deleted on the
-- owner's data-rights request (DELETE_DIGITAL_MEMORY) moves to ERASED. An ERASED card is never
-- refilled or re-activated; the AR still recognises the ring but the card shows no content.
-- The baseline CHECK only allows PENDING, ACTIVE, DISABLED, DELETED, so it is replaced.
-- No row changes: existing statuses stay valid under the new CHECK.
--
-- Rollback (manual, forward recovery): move ERASED cards to DELETED, then restore the baseline
-- CHECK (status IN ('PENDING','ACTIVE','DISABLED','DELETED')).
BEGIN;

ALTER TABLE memory.memory_cards
  DROP CONSTRAINT IF EXISTS memory_memory_cards_a875f08b_ck;

ALTER TABLE memory.memory_cards
  ADD CONSTRAINT memory_memory_cards_status_ck
  CHECK (status IN ('PENDING', 'ACTIVE', 'DISABLED', 'DELETED', 'ERASED'));

COMMIT;
