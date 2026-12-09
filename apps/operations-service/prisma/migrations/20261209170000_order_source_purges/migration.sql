-- C2 (WP9, Leader decision 09/12/2026): fingerprint / soundwave source data of an order cancelled
-- before the Production Lock is deleted 30 days after the cancellation.
-- One row per order, written in the same transaction as the Operations pre-lock cancellation stop
-- (fulfillment ORDER_CANCELLATION_STARTED). The purge job deletes the order's objects under
-- personalization/{fingerprint|soundwave|ar}/{orderId}/ and the DB references to them, then sets
-- purged_at and result_json. The row itself is kept as the audit record.
-- New table only: no existing row, constraint or reader changes. No cross-service FK: order_id and
-- cancellation_request_id are logical references to Commerce.
--
-- Rollback (manual, forward recovery): DROP TABLE personalization.order_source_purges;
-- pre-lock cancellations then fail at the Operations stop until the table is restored.
BEGIN;

CREATE TABLE personalization.order_source_purges (
  order_id UUID NOT NULL,
  cancellation_request_id UUID NOT NULL,
  reason VARCHAR(40) NOT NULL,
  scheduled_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  due_at TIMESTAMPTZ(6) NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ(6),
  last_error TEXT,
  purged_at TIMESTAMPTZ(6),
  result_json JSONB,
  CONSTRAINT order_source_purges_pkey PRIMARY KEY (order_id),
  CONSTRAINT personalization_order_source_purges_reason_ck
    CHECK (reason IN ('ORDER_CANCELLED_BEFORE_LOCK')),
  CONSTRAINT personalization_order_source_purges_due_ck CHECK (due_at >= scheduled_at),
  CONSTRAINT personalization_order_source_purges_attempt_count_ck CHECK (attempt_count >= 0)
);

-- The purge job only reads rows that are not purged yet, oldest due first.
CREATE INDEX personalization_order_source_purges_due_idx
  ON personalization.order_source_purges (due_at)
  WHERE purged_at IS NULL;

COMMIT;
