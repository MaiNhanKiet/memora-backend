-- Central system configurations (APPROVED 2026-12-10, docs/plans/active/platform-audit-and-configurations.md A1, A2).
-- platform.system_configurations becomes the single store of the 12 registry keys
-- (libs/contracts/src/experience/system-configuration.registry.ts). Each change adds a row with
-- version_no + 1 and status ACTIVE; the previous row becomes INACTIVE with effective_to set.
--
-- 1. request_id: idempotency key of the change that created the row (NULL for this seed).
-- 2. At most one ACTIVE row per key (the baseline only had UNIQUE (config_key, version_no)).
-- 3. Seed version 1 ACTIVE of every key with the registry default. DELIVERY_BOOKABLE_CAPACITY_RATIO
--    and REDELIVERY_FEE_VND carry the values in force in fulfillment.operational_settings on
--    production (0.85 and 30000, never changed). This migration cannot read the Operations schema;
--    if an Admin changed either value before this release, re-enter it in the new screen.
--    ON CONFLICT DO NOTHING: a key that already has a row (version 1 or an ACTIVE row) is kept.
--
-- Rollback (manual, before any Admin change depends on the store):
--   DELETE FROM platform.system_configurations WHERE request_id IS NULL AND version_no = 1;
--   DROP INDEX platform.platform_system_configurations_request_id_uq;
--   DROP INDEX platform.platform_system_configurations_active_key_uq;
--   ALTER TABLE platform.system_configurations DROP COLUMN request_id;
BEGIN;

ALTER TABLE platform.system_configurations ADD COLUMN request_id UUID;

CREATE UNIQUE INDEX platform_system_configurations_active_key_uq
  ON platform.system_configurations (config_key)
  WHERE status = 'ACTIVE';

CREATE UNIQUE INDEX platform_system_configurations_request_id_uq
  ON platform.system_configurations (request_id)
  WHERE request_id IS NOT NULL;

COMMENT ON COLUMN platform.system_configurations.request_id IS 'Idempotency key (UUID) of the Admin change that created this version; NULL for the migration seed.';

INSERT INTO platform.system_configurations
  (config_key, config_value_json, value_type, version_no, status, description, effective_from)
VALUES
  ('DELIVERY_BOOKABLE_CAPACITY_RATIO', '0.85'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Share of the DRAFT trip capacity of a day that customers may book.', now()),
  ('REDELIVERY_FEE_VND', '30000'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Fee of a customer-fault redelivery in VND.', now()),
  ('DELIVERY_BOOKING_CUTOFF_TIME', '"15:00"'::jsonb, 'TIME', 1, 'ACTIVE', 'Booking and payment cutoff on the day before the delivery date (Vietnam time).', now()),
  ('DELIVERY_HOLD_HOURS', '24'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Hours an unpaid home-delivery booking is held.', now()),
  ('DELIVERY_HOLD_REMINDER_HOURS', '12'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Hours before the hold deadline when the payment reminder is sent; 0 sends none.', now()),
  ('DELIVERY_BOOKING_WINDOW_DAYS', '30'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Latest bookable delivery date, in calendar days after today.', now()),
  ('ROUTE_DEPARTURE_TIME', '"08:00"'::jsonb, 'TIME', 1, 'ACTIVE', 'Time a delivery trip leaves the Store (Vietnam time).', now()),
  ('ROUTE_FIRST_STOP_MAX_MINUTES', '60'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Minutes after departure before which the first customer is not served.', now()),
  ('ROUTE_SERVICE_MINUTES_PER_STOP', '10'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Minutes spent at each customer stop.', now()),
  ('ROUTE_MAX_DURATION_HOURS', '8.5'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Longest trip from departure to the return to the Store, in hours.', now()),
  ('MANAGER_ALERT_EMAIL', '""'::jsonb, 'EMAIL', 1, 'ACTIVE', 'Mailbox of the Manager alerts; empty uses OPERATIONS_PICKUP_MANAGER_EMAIL.', now()),
  ('AUDIT_LOG_RETENTION_DAYS', '365'::jsonb, 'NUMBER', 1, 'ACTIVE', 'Days a user audit log row is kept.', now())
ON CONFLICT DO NOTHING;

COMMIT;
