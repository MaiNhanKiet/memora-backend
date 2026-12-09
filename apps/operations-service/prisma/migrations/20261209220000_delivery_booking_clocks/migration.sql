-- B11 (Leader decision 09/12/2026, docs/plans/active/business-decisions-1209.md WP8):
-- 30-day clock of a home-delivery order that has no valid booking.
--   started_at: when the "QC passed, please book" email was sent (real send time, also for a backfill).
--   accumulated_seconds + (now - running_since): time without a valid booking.
--   running_since: set while the clock runs; paused_reason is set while it does not:
--     VALID_BOOKING (a valid booking exists), STORE_UNSCHEDULED (the Store removed the booking, until the
--     customer books again), HANDED_OVER or SWITCHED_TO_PICKUP (the clock ended, ended_at is set).
--   escalated_at: set once when the clock reached 30 days (one Manager email, or the first-run summary).
--   manager_note*: the Manager's latest note on the case (each note is also a fulfillment event).
--   source: LIVE (started by the QC email) or BACKFILL (computed from history by the first run).
-- Nothing is written while OPERATIONS_UNBOOKED_CLOCK_ENABLED is false. No automatic action is taken.
-- Additive only. No cross-service FK: order_id and the user id are logical references.
--
-- Rollback (manual, forward recovery; the code that reads this table must be rolled back first):
--   DROP TABLE fulfillment.delivery_booking_clocks;
BEGIN;

CREATE TABLE fulfillment.delivery_booking_clocks (
  order_id UUID PRIMARY KEY,
  started_at TIMESTAMPTZ(6) NOT NULL,
  accumulated_seconds INTEGER NOT NULL DEFAULT 0 CHECK (accumulated_seconds >= 0),
  running_since TIMESTAMPTZ(6),
  paused_reason VARCHAR(30)
    CHECK (paused_reason IN ('VALID_BOOKING', 'STORE_UNSCHEDULED', 'HANDED_OVER', 'SWITCHED_TO_PICKUP')),
  ended_at TIMESTAMPTZ(6),
  escalated_at TIMESTAMPTZ(6),
  manager_note VARCHAR(1000),
  manager_note_by_user_id UUID,
  manager_note_at TIMESTAMPTZ(6),
  source VARCHAR(20) NOT NULL DEFAULT 'LIVE' CHECK (source IN ('LIVE', 'BACKFILL')),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  -- The clock either runs or has a reason not to.
  CONSTRAINT fulfillment_delivery_booking_clocks_state_ck
    CHECK ((running_since IS NULL) = (paused_reason IS NOT NULL)),
  -- Only an end reason ends the clock, and an ended clock has its end time.
  CONSTRAINT fulfillment_delivery_booking_clocks_end_ck
    CHECK ((ended_at IS NOT NULL) = COALESCE(paused_reason IN ('HANDED_OVER', 'SWITCHED_TO_PICKUP'), false)),
  CONSTRAINT fulfillment_delivery_booking_clocks_note_ck
    CHECK ((manager_note_at IS NULL) = (manager_note_by_user_id IS NULL))
);

-- Daily escalation scan and the Manager list read the open clocks.
CREATE INDEX fulfillment_delivery_booking_clocks_open_idx
  ON fulfillment.delivery_booking_clocks (escalated_at) WHERE ended_at IS NULL;

COMMIT;
