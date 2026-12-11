-- Notification recipient check (fix, 2026-12-11, Kiệt). Since the inbox migration
-- (20261210160000) a customer notice can be addressed only by recipient_customer_identity_id
-- (inbox-only types such as PAYMENT_SUCCEEDED, DESIGN_APPROVED, ORDER_IN_PRODUCTION), but the
-- baseline check still required recipient_user_id or recipient_email, so every such insert failed
-- with 23514. The check now accepts any of the three recipients. Relaxing only: no row changes.
--
-- Rollback (manual, only if no row relies on the customer identity alone):
--   ALTER TABLE platform.notifications DROP CONSTRAINT platform_notifications_9f5e6119_ck;
--   ALTER TABLE platform.notifications ADD CONSTRAINT platform_notifications_9f5e6119_ck
--     CHECK (recipient_user_id IS NOT NULL OR recipient_email IS NOT NULL);
BEGIN;

ALTER TABLE platform.notifications DROP CONSTRAINT IF EXISTS platform_notifications_9f5e6119_ck;
ALTER TABLE platform.notifications ADD CONSTRAINT platform_notifications_9f5e6119_ck
  CHECK (
    recipient_user_id IS NOT NULL
    OR recipient_customer_identity_id IS NOT NULL
    OR recipient_email IS NOT NULL
  );

COMMIT;
