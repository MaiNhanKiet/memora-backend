-- Plan E (commerce-notification-outbox, APPROVED 10/12/2026), C-1: transactional outbox for the
-- customer inbox notifications Commerce sends to Experience EnqueueNotification.
-- A notice is inserted in the same transaction as the state transition that caused it; the relay
-- worker forwards PENDING rows with retry (10 attempts, 30 s x 2^n capped at 1 hour), then marks
-- them SENT or FAILED. SENT rows are purged after 30 days; FAILED rows are kept for manual handling.
-- event_id is the Experience dedupeKey (`<TYPE>:<entityId>[:<version>]`): a duplicate insert is
-- ignored (ON CONFLICT DO NOTHING). Additive only: a new table, no change to existing tables.
BEGIN;

CREATE TABLE ordering.notification_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL,
    notification_type TEXT NOT NULL,
    -- ORDER (subject_id = orders.id) or PAYMENT_TRANSACTION (subject_id = payment_transactions.id).
    subject_kind TEXT NOT NULL,
    subject_id UUID NOT NULL,
    variables JSONB NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    last_error TEXT,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ(6),
    CONSTRAINT notification_outbox_status_ck CHECK (status IN ('PENDING', 'SENT', 'FAILED'))
);

CREATE UNIQUE INDEX notification_outbox_event_id_uq ON ordering.notification_outbox (event_id);
CREATE INDEX notification_outbox_status_next_attempt_idx
    ON ordering.notification_outbox (status, next_attempt_at);

COMMIT;
