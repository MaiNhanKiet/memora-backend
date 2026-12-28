-- P5: allow the NEED_MORE_INFO claim status. Only widens the CHECK; no data changes.
-- claim_events.event_type is unchanged: decisions use MANAGER_DECISION and STATUS_CHANGED.
BEGIN;

ALTER TABLE after_sales.claims
  DROP CONSTRAINT after_sales_claims_ecc4fdde_ck,
  ADD CONSTRAINT after_sales_claims_ecc4fdde_ck
    CHECK (status IN (
      'DRAFT', 'SUBMITTED', 'TRIAGE_PENDING', 'INSPECTION_REQUIRED',
      'DECISION_PENDING', 'NEED_MORE_INFO', 'RESOLUTION_IN_PROGRESS',
      'READY_FOR_RETURN', 'CLOSED', 'REJECTED', 'CANCELLED'
    ));

COMMIT;
