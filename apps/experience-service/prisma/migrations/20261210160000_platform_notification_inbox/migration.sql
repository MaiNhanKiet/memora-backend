-- Notification inbox, phase 1 (APPROVED 2026-12-10, docs/plans/active/notification-realtime-push.md
-- sections 4 and 10). One platform.notifications row per event and recipient (the inbox item) plus
-- one platform.notification_deliveries row per channel (EMAIL now, PUSH per device in phase 3).
-- push_devices and notification_outbox are created now so phases 3 and 4 need no extra DDL; no code
-- writes them yet.
--
-- Defensive although production holds 0 notification rows: every legacy row is backfilled (event_id
-- from dedupe_key, an EMAIL delivery for each EMAIL row, inbox_visible for shipper IN_APP rows).
-- The legacy columns channel, status, attempt_count, failure_reason, scheduled_at and sent_at stay
-- for one release and are no longer written (see the column comments).
--
-- Rollback (manual, forward recovery, only before clients depend on the inbox):
--   DROP TABLE platform.notification_outbox;
--   DROP TABLE platform.notification_deliveries;
--   DROP TABLE platform.push_devices;
--   DROP INDEX platform.platform_notifications_event_id_uq, platform.platform_notifications_user_inbox_idx,
--     platform.platform_notifications_customer_inbox_idx, platform.platform_notifications_user_unread_idx,
--     platform.platform_notifications_customer_unread_idx, platform.platform_notifications_created_at_idx;
--   ALTER TABLE platform.notifications DROP COLUMN event_id, DROP COLUMN data_json,
--     DROP COLUMN deleted_at, DROP COLUMN inbox_visible, ALTER COLUMN created_at SET DEFAULT now();
--   CREATE INDEX platform_notifications_pending_sweep_idx ON platform.notifications (status, scheduled_at)
--     WHERE status = 'PENDING';
BEGIN;

-- 1. Inbox columns on notifications.
ALTER TABLE platform.notifications
  ADD COLUMN IF NOT EXISTS event_id VARCHAR(160),
  ADD COLUMN IF NOT EXISTS data_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS inbox_visible BOOLEAN NOT NULL DEFAULT false;

-- Cursor paging compares created_at with a millisecond JavaScript Date: keep the column at that
-- precision so (created_at, id) cursors are exact.
UPDATE platform.notifications
  SET created_at = date_trunc('milliseconds', created_at)
  WHERE created_at <> date_trunc('milliseconds', created_at);
ALTER TABLE platform.notifications
  ALTER COLUMN created_at SET DEFAULT date_trunc('milliseconds', now());

UPDATE platform.notifications
  SET event_id = COALESCE(dedupe_key, 'legacy:' || id::text)
  WHERE event_id IS NULL;
ALTER TABLE platform.notifications ALTER COLUMN event_id SET NOT NULL;

-- Shipper in-app notices (AnnounceDeliveryTrip / AnnounceShipperDeliveryChange) were the only
-- inbox rows before this migration.
UPDATE platform.notifications
  SET inbox_visible = true
  WHERE channel = 'IN_APP' AND status IN ('SENT', 'READ') AND recipient_user_id IS NOT NULL;

UPDATE platform.notifications
  SET data_json = jsonb_strip_nulls(jsonb_build_object(
    'notificationId', id::text,
    'type', notification_type,
    'referenceType', reference_type,
    'referenceId', reference_id::text))
  WHERE data_json = '{}'::jsonb;

ALTER TABLE platform.notifications DROP CONSTRAINT IF EXISTS platform_notifications_data_json_ck;
ALTER TABLE platform.notifications
  ADD CONSTRAINT platform_notifications_data_json_ck CHECK (jsonb_typeof(data_json) = 'object');

CREATE UNIQUE INDEX IF NOT EXISTS platform_notifications_event_id_uq
  ON platform.notifications (event_id);
CREATE INDEX IF NOT EXISTS platform_notifications_user_inbox_idx
  ON platform.notifications (recipient_user_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND inbox_visible;
CREATE INDEX IF NOT EXISTS platform_notifications_customer_inbox_idx
  ON platform.notifications (recipient_customer_identity_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND inbox_visible;
CREATE INDEX IF NOT EXISTS platform_notifications_user_unread_idx
  ON platform.notifications (recipient_user_id)
  WHERE read_at IS NULL AND deleted_at IS NULL AND inbox_visible;
CREATE INDEX IF NOT EXISTS platform_notifications_customer_unread_idx
  ON platform.notifications (recipient_customer_identity_id)
  WHERE read_at IS NULL AND deleted_at IS NULL AND inbox_visible;
-- Retention worker (decision N6) deletes by age.
CREATE INDEX IF NOT EXISTS platform_notifications_created_at_idx
  ON platform.notifications (created_at);

COMMENT ON COLUMN platform.notifications.event_id IS 'Idempotency key of the source event (the caller dedupe_key). dedupe_key keeps the same value as an alias.';
COMMENT ON COLUMN platform.notifications.data_json IS 'Minimal navigation data: notificationId, type, referenceType, referenceId, actionPath. Never sensitive data.';
COMMENT ON COLUMN platform.notifications.deleted_at IS 'Soft delete by the recipient (DELETE /notifications/:id).';
COMMENT ON COLUMN platform.notifications.inbox_visible IS 'True when the recipient has an account inbox. False for guest/email-only recipients and Manager alerts (decision N3).';
COMMENT ON COLUMN platform.notifications.channel IS 'Deprecated since 20261210160000: not written; see notification_deliveries.channel.';
COMMENT ON COLUMN platform.notifications.status IS 'Deprecated since 20261210160000: not written; see notification_deliveries.status.';
COMMENT ON COLUMN platform.notifications.attempt_count IS 'Deprecated since 20261210160000: not written; see notification_deliveries.attempt_count.';
COMMENT ON COLUMN platform.notifications.failure_reason IS 'Deprecated since 20261210160000: not written; see notification_deliveries.last_error.';
COMMENT ON COLUMN platform.notifications.sent_at IS 'Deprecated since 20261210160000: not written; see notification_deliveries.sent_at.';
COMMENT ON COLUMN platform.notifications.scheduled_at IS 'Deprecated since 20261210160000: not written; see notification_deliveries.scheduled_at.';

-- 2. Push devices (phase 3 writes them). No FK to iam.users: no foreign keys across services.
CREATE TABLE IF NOT EXISTS platform.push_devices (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    installation_id VARCHAR(100) NOT NULL,
    fcm_token VARCHAR(4096) NOT NULL,
    platform VARCHAR(10) NOT NULL,
    app_version VARCHAR(40),
    active BOOLEAN NOT NULL DEFAULT true,
    last_seen_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT push_devices_pkey PRIMARY KEY (id),
    CONSTRAINT platform_push_devices_platform_ck CHECK (platform IN ('IOS', 'ANDROID')),
    CONSTRAINT platform_push_devices_installation_id_ck CHECK (length(installation_id) > 0),
    CONSTRAINT platform_push_devices_fcm_token_ck CHECK (length(fcm_token) > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS platform_push_devices_installation_id_uq
  ON platform.push_devices (installation_id);
CREATE UNIQUE INDEX IF NOT EXISTS platform_push_devices_fcm_token_uq
  ON platform.push_devices (fcm_token);
CREATE INDEX IF NOT EXISTS platform_push_devices_active_user_idx
  ON platform.push_devices (user_id) WHERE active;
COMMENT ON TABLE platform.push_devices IS 'Mobile installations for FCM push. One row per installation; a new login moves the owner.';

-- 3. Deliveries: one row per channel (EMAIL) or per device (PUSH).
CREATE TABLE IF NOT EXISTS platform.notification_deliveries (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    notification_id UUID NOT NULL,
    channel VARCHAR(20) NOT NULL,
    push_device_id UUID,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_error VARCHAR(200),
    provider_message_id VARCHAR(200),
    scheduled_at TIMESTAMPTZ(6),
    sent_at TIMESTAMPTZ(6),
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT notification_deliveries_pkey PRIMARY KEY (id),
    CONSTRAINT platform_notification_deliveries_channel_ck CHECK (channel IN ('EMAIL', 'PUSH')),
    CONSTRAINT platform_notification_deliveries_status_ck CHECK (status IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED')),
    CONSTRAINT platform_notification_deliveries_attempt_count_ck CHECK (attempt_count >= 0),
    CONSTRAINT platform_notification_deliveries_device_ck CHECK (channel = 'PUSH' OR push_device_id IS NULL),
    CONSTRAINT platform_notification_deliveries_notification_id_fk FOREIGN KEY (notification_id)
      REFERENCES platform.notifications (id) ON UPDATE RESTRICT ON DELETE CASCADE,
    CONSTRAINT platform_notification_deliveries_push_device_id_fk FOREIGN KEY (push_device_id)
      REFERENCES platform.push_devices (id) ON UPDATE RESTRICT ON DELETE SET NULL
);
-- Unique (notification_id, channel, push_device_id), with NULL device counted once.
CREATE UNIQUE INDEX IF NOT EXISTS platform_notification_deliveries_channel_uq
  ON platform.notification_deliveries (notification_id, channel)
  WHERE push_device_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS platform_notification_deliveries_device_uq
  ON platform.notification_deliveries (notification_id, channel, push_device_id)
  WHERE push_device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_notification_deliveries_pending_sweep_idx
  ON platform.notification_deliveries (channel, status, scheduled_at)
  WHERE status = 'PENDING';
-- Retention skips notifications that still have a PENDING delivery.
CREATE INDEX IF NOT EXISTS platform_notification_deliveries_pending_notification_idx
  ON platform.notification_deliveries (notification_id)
  WHERE status = 'PENDING';
COMMENT ON TABLE platform.notification_deliveries IS 'Per-channel delivery of a notification. EMAIL: one row; PUSH: one row per device (phase 3).';

-- Backfill: every legacy EMAIL row becomes notification + EMAIL delivery (READ is not a delivery state).
INSERT INTO platform.notification_deliveries
  (notification_id, channel, status, attempt_count, last_error, scheduled_at, sent_at, created_at, updated_at)
SELECT n.id, 'EMAIL',
       CASE n.status WHEN 'READ' THEN 'SENT' ELSE n.status END,
       n.attempt_count, left(n.failure_reason, 200), n.scheduled_at, n.sent_at, n.created_at, now()
FROM platform.notifications n
WHERE n.channel = 'EMAIL'
  AND NOT EXISTS (
    SELECT 1 FROM platform.notification_deliveries d
    WHERE d.notification_id = n.id AND d.channel = 'EMAIL'
  );

-- The sweep now reads notification_deliveries.
DROP INDEX IF EXISTS platform.platform_notifications_pending_sweep_idx;

-- 4. Outbox (phase 4 dispatcher claims rows with FOR UPDATE SKIP LOCKED).
CREATE TABLE IF NOT EXISTS platform.notification_outbox (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    notification_id UUID,
    kind VARCHAR(30) NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    locked_by VARCHAR(100),
    locked_until TIMESTAMPTZ(6),
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT notification_outbox_pkey PRIMARY KEY (id),
    CONSTRAINT platform_notification_outbox_kind_ck CHECK (kind IN ('PUBLISH_CREATED', 'PUBLISH_STATE', 'ENQUEUE_EMAIL', 'ENQUEUE_PUSH')),
    CONSTRAINT platform_notification_outbox_status_ck CHECK (status IN ('PENDING', 'DONE', 'FAILED')),
    CONSTRAINT platform_notification_outbox_attempts_ck CHECK (attempts >= 0),
    CONSTRAINT platform_notification_outbox_payload_json_ck CHECK (jsonb_typeof(payload_json) = 'object'),
    CONSTRAINT platform_notification_outbox_notification_id_fk FOREIGN KEY (notification_id)
      REFERENCES platform.notifications (id) ON UPDATE RESTRICT ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS platform_notification_outbox_status_available_idx
  ON platform.notification_outbox (status, available_at);
COMMENT ON TABLE platform.notification_outbox IS 'Transactional outbox of notification side effects (Redis publish, email/push enqueue). Written from phase 4.';

-- Decision N6: notification retention is a central configuration key (default 180 days).
INSERT INTO platform.system_configurations
  (config_key, config_value_json, value_type, version_no, status, description, effective_from)
VALUES
  ('NOTIFICATION_RETENTION_DAYS', '180'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Days a notification is kept in the inbox.', now())
ON CONFLICT DO NOTHING;

COMMIT;
