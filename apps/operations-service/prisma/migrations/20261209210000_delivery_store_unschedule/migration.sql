-- B5 (Leader decision 09/12/2026, docs/plans/active/business-decisions-1209.md WP6):
-- a Manager may unschedule a home-delivery booking whose trip is not released yet. The booking gets the
-- new status CANCELLED_BY_STORE so it is told apart from a release for non-payment (CANCELLED).
-- The old list was created as an unnamed column CHECK by 20261205140000_phase4_pickup_appointments
-- (status IN ('SCHEDULED', 'SUPERSEDED', 'CANCELLED', 'COMPLETED')). The table is not in the 0_baseline
-- and no later migration renamed or replaced that CHECK, so PostgreSQL named it appointments_status_check
-- (<table>_<column>_check). The block below checks that exactly this constraint exists and is the status
-- list before it is dropped; otherwise it raises and the whole migration rolls back.
--
-- Rollback (manual; only while no row has CANCELLED_BY_STORE, and after the code is rolled back):
--   ALTER TABLE fulfillment.appointments DROP CONSTRAINT fulfillment_appointments_status_ck,
--     ADD CONSTRAINT appointments_status_check
--     CHECK (status IN ('SCHEDULED', 'SUPERSEDED', 'CANCELLED', 'COMPLETED'));
BEGIN;

DO $$
DECLARE
  definition TEXT;
BEGIN
  SELECT pg_get_constraintdef(con.oid) INTO definition
  FROM pg_constraint con
  WHERE con.conrelid = 'fulfillment.appointments'::regclass
    AND con.contype = 'c'
    AND con.conname = 'appointments_status_check';
  IF definition IS NULL
    OR definition NOT LIKE '%status%'
    OR definition NOT LIKE '%SUPERSEDED%' THEN
    RAISE EXCEPTION 'fulfillment.appointments: expected status check appointments_status_check, found %',
      COALESCE(definition, 'none');
  END IF;
END $$;

-- No IF EXISTS: the check above already proved the name.
ALTER TABLE fulfillment.appointments
  DROP CONSTRAINT appointments_status_check,
  ADD CONSTRAINT fulfillment_appointments_status_ck
    CHECK (status IN ('SCHEDULED', 'SUPERSEDED', 'CANCELLED', 'CANCELLED_BY_STORE', 'COMPLETED'));

COMMIT;
