-- The receipt or the invoice of a payment, as a file that never changes again: one per payment
-- (docs/plans/active/ordering-v3.md, section 9.1). An invoice is made by the payment that completes the order.
CREATE TABLE ordering.order_documents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id    UUID NOT NULL UNIQUE REFERENCES ordering.payments (id),
  document_type TEXT NOT NULL CHECK (document_type IN ('RECEIPT','INVOICE')),
  asset_id      UUID NOT NULL UNIQUE REFERENCES platform.assets (id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
