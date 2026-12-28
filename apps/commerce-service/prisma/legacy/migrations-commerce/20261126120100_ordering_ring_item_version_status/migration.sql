-- D-P-20 (decided 2026-11-26): final list of Ring Item Version statuses.
--   DRAFT -> READY_FOR_REVIEW (customer approval, PERSO-018) -> SUBMITTED (PERSO-019)
--   -> MANAGER_APPROVED | CHANGES_REQUESTED (PERSO-022); READY_FOR_REVIEW / CHANGES_REQUESTED -> DRAFT
--   when the customer edits again; an applied change request (PERSO-025) creates a new DRAFT version
--   and the old one becomes SUPERSEDED; CANCELLED when the order is cancelled.
-- Fails (and changes nothing) if a row holds another value, so unknown data is never silently kept.
ALTER TABLE ordering.ring_item_versions
  DROP CONSTRAINT IF EXISTS ordering_ring_item_versions_status_ck;
ALTER TABLE ordering.ring_item_versions
  ADD CONSTRAINT ordering_ring_item_versions_status_ck
  CHECK (status IN ('DRAFT','READY_FOR_REVIEW','SUBMITTED','MANAGER_APPROVED','CHANGES_REQUESTED','SUPERSEDED','CANCELLED'));
