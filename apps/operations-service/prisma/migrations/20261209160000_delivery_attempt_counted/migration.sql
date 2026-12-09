-- B10 (Leader decision 09/12/2026, docs/plans/active/business-decisions-1209.md WP7):
-- a failed home delivery whose reason is a MEMORA fault (SYSTEM_UNAVAILABLE, PACKAGE_DAMAGED)
-- does not count toward the 2-attempt limit, and its redelivery fee is 0, once the Manager
-- confirms the reason while opening the redelivery. A rejected reason counts as before.
--   attempt_counted: false only when the Manager confirmed the MEMORA fault. Every existing row
--     keeps true, so the current limit and fees do not change for past attempts.
--   fault_confirmed_by_user_id / fault_confirmed_at: who reviewed the MEMORA-fault reason and when,
--     whether the Manager confirmed it (attempt_counted false) or rejected it (attempt_counted true).
-- attempt_no stays the sequence number of the delivery attempt.
-- Additive only. No cross-service FK: the user id is a logical reference to IAM.
--
-- Rollback (manual, forward recovery; the code that reads these columns must be rolled back first):
--   ALTER TABLE fulfillment.deliveries DROP CONSTRAINT fulfillment_deliveries_fault_confirmation_ck,
--     DROP COLUMN fault_confirmed_at, DROP COLUMN fault_confirmed_by_user_id, DROP COLUMN attempt_counted;
BEGIN;

ALTER TABLE fulfillment.deliveries
  ADD COLUMN attempt_counted BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN fault_confirmed_by_user_id UUID,
  ADD COLUMN fault_confirmed_at TIMESTAMPTZ(6);

-- Who and when go together, and an attempt only stops counting through a recorded confirmation.
ALTER TABLE fulfillment.deliveries
  ADD CONSTRAINT fulfillment_deliveries_fault_confirmation_ck CHECK (
    (fault_confirmed_at IS NULL) = (fault_confirmed_by_user_id IS NULL)
    AND (attempt_counted OR fault_confirmed_at IS NOT NULL)
  );

COMMIT;
