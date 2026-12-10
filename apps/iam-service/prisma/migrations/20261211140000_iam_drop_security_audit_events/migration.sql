-- Drop the legacy IAM security audit table (user-approved 2026-12-10).
-- Since plan platform-audit-and-configurations B4 (APPROVED 2026-12-10) IAM no longer writes
-- iam.security_audit_events: security events go to platform.audit_logs through the
-- platform-audit queue, and GET /admin/users/{userId}/security-audit-events reads Experience.
-- The 123 legacy rows were backfilled into platform.audit_logs on the server
-- (npm run iam:security-audit:backfill -- --apply), so no data is lost.
-- Deploy order: release the code without SecurityAuditRepository first (it is the only reader),
-- then apply this migration.
--
-- Rollback (forward recovery): the table cannot be restored from this repository with its rows.
-- Recreate it from migration 20261019020000_iam_security_audit_events and restore the rows from
-- the pre-release pg_dump if they are needed; platform.audit_logs keeps the same events.
BEGIN;

DROP TABLE "iam"."security_audit_events";

COMMIT;
