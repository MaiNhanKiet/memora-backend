BEGIN;

ALTER TABLE after_sales.claim_events
  DROP CONSTRAINT after_sales_claim_events_ba1f7f80_ck,
  ADD CONSTRAINT after_sales_claim_events_ba1f7f80_ck
    CHECK (event_type IN (
      'STATUS_CHANGED', 'MANAGER_DECISION', 'SLA_PAUSED', 'SLA_RESUMED',
      'RESOLUTION', 'EVIDENCE_ADDED'
    ));

COMMIT;
