CREATE TABLE ordering.sales_document_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_kind VARCHAR(10) NOT NULL,
    order_id UUID NOT NULL,
    transaction_id UUID,
    run_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    lease_id UUID,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    published_at TIMESTAMPTZ(6),
    snapshot JSONB,
    CONSTRAINT sales_document_jobs_order_fk FOREIGN KEY (order_id) REFERENCES ordering.orders(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT sales_document_jobs_transaction_fk FOREIGN KEY (transaction_id) REFERENCES ordering.payment_transactions(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT sales_document_jobs_target_ck CHECK (
        (document_kind = 'RECEIPT' AND transaction_id IS NOT NULL)
        OR (document_kind = 'INVOICE' AND transaction_id IS NULL)
    ),
    CONSTRAINT sales_document_jobs_publication_ck CHECK (
        (published_at IS NULL AND snapshot IS NULL)
        OR (published_at IS NOT NULL AND snapshot IS NOT NULL AND lease_id IS NULL)
    )
);

CREATE UNIQUE INDEX sales_document_jobs_transaction_uq ON ordering.sales_document_jobs(transaction_id);
CREATE UNIQUE INDEX sales_document_jobs_invoice_uq ON ordering.sales_document_jobs(order_id) WHERE (document_kind)::text = 'INVOICE'::text;
CREATE INDEX sales_document_jobs_pending_idx ON ordering.sales_document_jobs(run_at, id) WHERE published_at IS NULL;
