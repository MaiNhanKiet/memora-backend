-- B2 (Leader decision 09/12/2026, docs/plans/active/business-decisions-1209.md WP5):
-- a home-delivery booking is held until min(start of the unpaid cycle + 24 hours, 15:00 D-1 Vietnam time).
-- appointments.payment_deadline_at keeps holding the deadline the release job uses; this column records
-- the start of the current unpaid cycle so that a reschedule while unpaid does not renew the 24 hours.
--   payment_hold_started_at: the first booking time of the current unpaid cycle. A booking after a release
--     for non-payment, or after the hold was confirmed paid, starts a new cycle.
-- Existing rows keep NULL: their stored deadline (15:00 D-1) is unchanged, and their next reschedule
-- starts a new cycle.
-- Additive only.
--
-- Rollback (manual, forward recovery; the code that reads this column must be rolled back first):
--   ALTER TABLE fulfillment.appointments DROP COLUMN payment_hold_started_at;
BEGIN;

ALTER TABLE fulfillment.appointments
  ADD COLUMN payment_hold_started_at TIMESTAMPTZ(6);

COMMIT;
