-- C3 / WP10 (approved 2026-12-09): refunds paid back through PayOS Payout ("chi ho").
-- Additive only. The full destination account number is never stored: it is read again from
-- PayOS payment information each time a payout is previewed or created.
BEGIN;

-- Source payment (ordering.payment_transactions.id) the customer chose for the refund of a
-- cancellation request. NULL: not chosen (auto-selected when the order has one paying account).
ALTER TABLE ordering.order_cancellation_requests
  ADD COLUMN refund_destination_payment_id UUID;

CREATE TABLE ordering.refund_payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    refund_transaction_id UUID NOT NULL,
    source_transaction_id UUID NOT NULL,
    reference_id VARCHAR(64) NOT NULL,
    idempotency_key UUID NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    payout_id VARCHAR(100),
    amount NUMERIC(18,2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'VND',
    estimated_fee NUMERIC(18,2),
    to_bin VARCHAR(10) NOT NULL,
    account_last4 VARCHAR(4) NOT NULL,
    recipient_name VARCHAR(200),
    lookup_verified BOOLEAN NOT NULL DEFAULT false,
    status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTING',
    approval_state VARCHAR(30),
    error_code VARCHAR(60),
    error_message VARCHAR(500),
    bank_reference VARCHAR(150),
    requested_by_user_id UUID NOT NULL,
    check_attempts INTEGER NOT NULL DEFAULT 0,
    next_check_at TIMESTAMPTZ(6),
    last_checked_at TIMESTAMPTZ(6),
    reconcile_stopped_at TIMESTAMPTZ(6),
    attention_reason VARCHAR(60),
    submitted_at TIMESTAMPTZ(6),
    completed_at TIMESTAMPTZ(6),
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT refund_payouts_refund_fk FOREIGN KEY (refund_transaction_id)
        REFERENCES ordering.payment_transactions(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT refund_payouts_source_fk FOREIGN KEY (source_transaction_id)
        REFERENCES ordering.payment_transactions(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT refund_payouts_status_ck CHECK (status IN (
        'SUBMITTING', 'PROCESSING', 'UNKNOWN', 'SUCCEEDED',
        'FAILED', 'CANCELLED', 'REJECTED', 'REVERSED'
    )),
    CONSTRAINT refund_payouts_amount_ck CHECK (amount > 0 AND amount = trunc(amount)),
    CONSTRAINT refund_payouts_fee_ck CHECK (estimated_fee IS NULL OR estimated_fee >= 0),
    CONSTRAINT refund_payouts_to_bin_ck CHECK (to_bin ~ '^[0-9]{6}$'),
    CONSTRAINT refund_payouts_account_last4_ck CHECK (account_last4 ~ '^[0-9]{1,4}$')
);

CREATE UNIQUE INDEX refund_payouts_reference_id_uq ON ordering.refund_payouts (reference_id);
CREATE UNIQUE INDEX refund_payouts_idempotency_key_uq ON ordering.refund_payouts (idempotency_key);
-- One payout per refund: at most one row that is in flight or succeeded. A failed payout returns
-- the refund to the manual path and never gets an automatic replacement.
CREATE UNIQUE INDEX refund_payouts_one_open_uq ON ordering.refund_payouts (refund_transaction_id)
    WHERE status IN ('SUBMITTING', 'PROCESSING', 'UNKNOWN', 'SUCCEEDED');
CREATE INDEX refund_payouts_refund_idx ON ordering.refund_payouts (refund_transaction_id, created_at);
CREATE INDEX refund_payouts_due_idx ON ordering.refund_payouts (next_check_at, id)
    WHERE status IN ('SUBMITTING', 'PROCESSING', 'UNKNOWN') AND reconcile_stopped_at IS NULL;

COMMIT;
