-- Platform audit log indexes (APPROVED 2026-12-10, docs/plans/active/platform-audit-and-configurations.md B3).
-- The baseline has no index on platform.audit_logs. The table is written by the platform-audit
-- queue worker (Gateway write requests, IAM security events) and read by GET /admin/audit-logs
-- (newest first, filtered by actor or entity) and by the daily retention purge (created_at).
-- Additive only: no row changes. The table is empty in production when this ships, so plain
-- CREATE INDEX inside the migration transaction is fine.
--
-- Rollback (manual):
--   DROP INDEX platform.platform_audit_logs_created_at_idx;
--   DROP INDEX platform.platform_audit_logs_actor_user_id_created_at_idx;
--   DROP INDEX platform.platform_audit_logs_actor_customer_identity_id_created_at_idx;
--   DROP INDEX platform.platform_audit_logs_entity_type_entity_id_created_at_idx;
BEGIN;

CREATE INDEX platform_audit_logs_created_at_idx
    ON platform.audit_logs (created_at);

CREATE INDEX platform_audit_logs_actor_user_id_created_at_idx
    ON platform.audit_logs (actor_user_id, created_at);

CREATE INDEX platform_audit_logs_actor_customer_identity_id_created_at_idx
    ON platform.audit_logs (actor_customer_identity_id, created_at);

CREATE INDEX platform_audit_logs_entity_type_entity_id_created_at_idx
    ON platform.audit_logs (entity_type, entity_id, created_at);

COMMIT;
