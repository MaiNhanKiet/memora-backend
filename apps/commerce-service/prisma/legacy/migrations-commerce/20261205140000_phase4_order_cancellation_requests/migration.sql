BEGIN;
CREATE TABLE ordering.order_cancellation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES ordering.orders(id) ON DELETE RESTRICT,
    requester_customer_identity_id UUID NOT NULL,
    reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
    status VARCHAR(25) NOT NULL DEFAULT 'REQUESTED'
      CHECK (status IN ('REQUESTED', 'PROCESSING', 'REFUND_PENDING', 'REJECTED', 'CANCELLED')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    requested_snapshot JSONB NOT NULL,
    decided_by_user_id UUID,
    decided_at TIMESTAMPTZ,
    decision_reason TEXT,
    approved_cost NUMERIC(18,2) CHECK (approved_cost >= 0),
    cost_evidence TEXT,
    decision_snapshot JSONB,
    payment_credit NUMERIC(18,2) CHECK (payment_credit >= 0),
    deduction_amount NUMERIC(18,2) CHECK (deduction_amount >= 0),
    refund_amount NUMERIC(18,2) CHECK (refund_amount >= 0)
);
CREATE UNIQUE INDEX ordering_cancellations_one_open ON ordering.order_cancellation_requests (order_id)
    WHERE status IN ('REQUESTED', 'PROCESSING', 'REFUND_PENDING');
CREATE INDEX ordering_cancellations_order_idx ON ordering.order_cancellation_requests (order_id, requested_at);
COMMIT;
