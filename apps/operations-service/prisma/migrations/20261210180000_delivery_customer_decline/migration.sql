-- 04b (decision 10/12/2026, docs/plans/active/fe-review-open-1210.md section 3): a customer's
-- NOT_AVAILABLE answer to the D-1 window, before the deadline, removes the home-delivery booking
-- from its DRAFT trip. The booking gets the new status CANCELLED_BY_CUSTOMER so it is told apart
-- from a release for non-payment (CANCELLED) and a Store unschedule (CANCELLED_BY_STORE).
-- The status list is the named CHECK fulfillment_appointments_status_ck created by
-- 20261209210000_delivery_store_unschedule. The block below checks that this exact constraint
-- exists and still lists CANCELLED_BY_STORE before it is replaced; otherwise it raises and the
-- whole migration rolls back. Additive only: every existing value stays allowed.
--
-- Rollback (manual; only while no row has CANCELLED_BY_CUSTOMER, and after the code is rolled back):
--   ALTER TABLE fulfillment.appointments DROP CONSTRAINT fulfillment_appointments_status_ck,
--     ADD CONSTRAINT fulfillment_appointments_status_ck
--     CHECK (status IN ('SCHEDULED', 'SUPERSEDED', 'CANCELLED', 'CANCELLED_BY_STORE', 'COMPLETED'));
BEGIN;

DO $$
DECLARE
  definition TEXT;
BEGIN
  SELECT pg_get_constraintdef(con.oid) INTO definition
  FROM pg_constraint con
  WHERE con.conrelid = 'fulfillment.appointments'::regclass
    AND con.contype = 'c'
    AND con.conname = 'fulfillment_appointments_status_ck';
  IF definition IS NULL
    OR definition NOT LIKE '%status%'
    OR definition NOT LIKE '%CANCELLED_BY_STORE%' THEN
    RAISE EXCEPTION 'fulfillment.appointments: expected status check fulfillment_appointments_status_ck, found %',
      COALESCE(definition, 'none');
  END IF;
END $$;

-- No IF EXISTS: the check above already proved the name.
ALTER TABLE fulfillment.appointments
  DROP CONSTRAINT fulfillment_appointments_status_ck,
  ADD CONSTRAINT fulfillment_appointments_status_ck
    CHECK (status IN ('SCHEDULED', 'SUPERSEDED', 'CANCELLED', 'CANCELLED_BY_STORE', 'CANCELLED_BY_CUSTOMER', 'COMPLETED'));

COMMIT;
