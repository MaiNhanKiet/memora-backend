-- Claim target completion (SLA COMPLETION milestone): the Manager sets it with the work decision
-- and may change it later with a reason. Each change is a TARGET_COMPLETION_CHANGED claim event
-- (metadata_json { from, to }). Additive: widens the event type list.
-- Rollback (only when no TARGET_COMPLETION_CHANGED row exists): restore the previous list.
BEGIN;

ALTER TABLE after_sales.claim_events
  DROP CONSTRAINT after_sales_claim_events_ba1f7f80_ck,
  ADD CONSTRAINT after_sales_claim_events_ba1f7f80_ck
    CHECK (event_type IN (
      'STATUS_CHANGED', 'MANAGER_DECISION', 'SLA_PAUSED', 'SLA_RESUMED',
      'RESOLUTION', 'EVIDENCE_ADDED', 'TARGET_COMPLETION_CHANGED'
    ));

COMMIT;
