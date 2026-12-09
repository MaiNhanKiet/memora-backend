-- B3, B8 (Leader decisions 09/12/2026, docs/plans/active/business-decisions-1209.md WP3):
-- operational settings that an ADMIN changes (permission SYSTEM_SETTINGS_MANAGE), with a change history.
--   DELIVERY_BOOKABLE_CAPACITY_RATIO: share of the DRAFT trip capacity of a day customers may book (0.5 to 1.0).
--   REDELIVERY_FEE_VND: fee of a customer-fault redelivery, fixed into deliveries.adjustment_amount
--     when the redelivery is opened (0 to 500000).
-- The application validates keys and ranges; value_json holds one JSON number.
-- Additive only. The two defaults keep the values that were hardcoded before this migration,
-- so behavior does not change until an ADMIN updates a setting. ON CONFLICT DO NOTHING keeps
-- a value that already exists.
-- No cross-service FK: user ids are logical references to IAM.
--
-- Rollback (manual, forward recovery; the code that reads these tables must be rolled back first):
--   DROP TABLE fulfillment.operational_setting_changes;
--   DROP TABLE fulfillment.operational_settings;
BEGIN;

CREATE TABLE fulfillment.operational_settings (
  key VARCHAR(80) PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_by_user_id UUID,
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE TABLE fulfillment.operational_setting_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(80) NOT NULL REFERENCES fulfillment.operational_settings(key) ON DELETE RESTRICT,
  old_value_json JSONB,
  new_value_json JSONB NOT NULL,
  changed_by_user_id UUID NOT NULL,
  request_id UUID NOT NULL,
  changed_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

-- Idempotency of the change API: one history row per requestId.
CREATE UNIQUE INDEX fulfillment_operational_setting_changes_request_id_uq
  ON fulfillment.operational_setting_changes (request_id);

INSERT INTO fulfillment.operational_settings (key, value_json)
VALUES
  ('DELIVERY_BOOKABLE_CAPACITY_RATIO', '0.85'::jsonb),
  ('REDELIVERY_FEE_VND', '30000'::jsonb)
ON CONFLICT (key) DO NOTHING;

COMMIT;
