ALTER TABLE ordering.orders
    ADD COLUMN payment_action_run_at TIMESTAMPTZ(6),
    ADD COLUMN payment_action_claim_id UUID,
    ADD COLUMN payment_action_retry_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN payment_attention_reason VARCHAR(64);

CREATE INDEX orders_payment_action_due_idx
    ON ordering.orders (payment_action_run_at, id)
    WHERE status IN ('AWAITING_P1', 'AWAITING_P2')
      AND payment_action_run_at IS NOT NULL;
