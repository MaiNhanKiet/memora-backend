-- Notification push + outbox dispatcher, phases 3 and 4 (APPROVED 2026-12-10,
-- docs/plans/active/notification-realtime-push.md sections 4, 7, 8 and 10). Additive only: two
-- nullable columns on notification_outbox, one nullable column on push_devices, three partial indexes.
--
-- * notification_outbox.last_error / processed_at: short error code of the last failed attempt and
--   the time a row became DONE (purge of DONE rows older than 7 days uses processed_at).
-- * push_devices.customer_identity_id: the verified customer identity of the user who registered the
--   installation. Inbox recipients are a user id or a customer identity id; a device is matched on
--   either, the same way the inbox matches the signed-in actor. No cross-service lookup.
-- * notification_deliveries FAILED index: periodic count of FAILED deliveries in the dispatcher log.
--
-- Rollback (manual, forward recovery):
--   DROP INDEX platform.platform_notification_outbox_done_idx,
--     platform.platform_push_devices_active_customer_idx,
--     platform.platform_notification_deliveries_failed_idx;
--   ALTER TABLE platform.notification_outbox DROP COLUMN last_error, DROP COLUMN processed_at;
--   ALTER TABLE platform.push_devices DROP COLUMN customer_identity_id;
BEGIN;

ALTER TABLE platform.notification_outbox
  ADD COLUMN IF NOT EXISTS last_error VARCHAR(200),
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ(6);
COMMENT ON COLUMN platform.notification_outbox.last_error IS 'Short error code of the last failed dispatch attempt (no payload data).';
COMMENT ON COLUMN platform.notification_outbox.processed_at IS 'Time the row became DONE; DONE rows older than 7 days are purged.';
CREATE INDEX IF NOT EXISTS platform_notification_outbox_done_idx
  ON platform.notification_outbox (processed_at)
  WHERE status = 'DONE';

ALTER TABLE platform.push_devices
  ADD COLUMN IF NOT EXISTS customer_identity_id UUID;
COMMENT ON COLUMN platform.push_devices.customer_identity_id IS 'Verified customer identity linked to user_id when the installation was registered; matches notifications addressed to the customer identity.';
CREATE INDEX IF NOT EXISTS platform_push_devices_active_customer_idx
  ON platform.push_devices (customer_identity_id)
  WHERE active AND customer_identity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS platform_notification_deliveries_failed_idx
  ON platform.notification_deliveries (updated_at)
  WHERE status = 'FAILED';

COMMIT;
