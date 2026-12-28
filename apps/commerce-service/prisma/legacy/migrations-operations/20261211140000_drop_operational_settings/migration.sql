-- Drop the legacy operational settings tables (user-approved 2026-12-10).
-- Since plan platform-audit-and-configurations A (released main@4cef299) the B3/B8 settings
-- (DELIVERY_BOOKABLE_CAPACITY_RATIO, REDELIVERY_FEE_VND) live in platform.system_configurations
-- and Operations reads them through SystemConfigurationReader. The route
-- /admin/operational-settings and the RPC OperationalSettingService were removed; no code reads
-- or writes these two tables any more. At the plan A audit they held only the two seeded
-- defaults and no change history.
-- Children first: operational_setting_changes references operational_settings(key).
--
-- Rollback (forward recovery): rerun migration 20261209150000_operational_settings, which
-- recreates both tables and seeds the two defaults.
BEGIN;

DROP TABLE fulfillment.operational_setting_changes;
DROP TABLE fulfillment.operational_settings;

COMMIT;
