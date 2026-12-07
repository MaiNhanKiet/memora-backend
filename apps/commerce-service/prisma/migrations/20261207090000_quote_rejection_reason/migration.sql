-- G06.3b: keep the customer's Final Quote rejection (reason, time, who).
-- Three nullable columns, no default and no backfill: old rows stay NULL and old code ignores them.
BEGIN;

ALTER TABLE ordering.quotes
  ADD COLUMN rejection_reason TEXT,
  ADD COLUMN rejected_at TIMESTAMPTZ,
  ADD COLUMN rejected_by_customer_identity_id UUID;

COMMIT;
