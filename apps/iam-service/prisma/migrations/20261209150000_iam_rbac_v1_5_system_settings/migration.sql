-- RBAC v1.5 (Leader-approved 2026-12-09, B3/B8 in docs/plans/active/business-decisions-1209.md WP3):
-- permission SYSTEM_SETTINGS_MANAGE for ADMIN only (change the Operations operational settings:
-- bookable delivery capacity ratio and redelivery fee). Data-only, idempotent, no DDL.
-- Source of truth: libs/contracts/src/iam/permissions.ts (PERMISSION_DEFINITIONS,
-- RBAC_V1_ROLE_PERMISSIONS). Keep names and descriptions identical.
--
-- Safety:
-- - An existing permission row is never updated or re-activated (ON CONFLICT DO NOTHING).
-- - The grant is added only when the ADMIN role and the permission are both active,
--   and only if the pair is missing. No other grant is touched.
-- - On a fresh database (roles not seeded yet) only the permission row is inserted.
--   The RBAC v1 bootstrap then adds the grant from the catalog.
-- Rollout: apply before deploying the Gateway route PATCH /admin/operational-settings/{key};
-- until then that route answers 403 for every caller.
-- Rollback (only if no API depends on it yet):
--   DELETE FROM "iam"."role_permissions" rp USING "iam"."permissions" p
--     WHERE rp."permission_id" = p."id" AND p."code" = 'SYSTEM_SETTINGS_MANAGE';
--   DELETE FROM "iam"."permissions" WHERE "code" = 'SYSTEM_SETTINGS_MANAGE';

INSERT INTO "iam"."permissions" ("code", "name", "description", "is_active")
VALUES
    (
        'SYSTEM_SETTINGS_MANAGE',
        'Manage system settings',
        'Change operational settings such as the bookable delivery capacity ratio and the redelivery fee; every change is recorded in a history.',
        true
    )
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "iam"."role_permissions" ("role_id", "permission_id", "granted_by_user_id")
SELECT r."id", p."id", NULL
FROM "iam"."roles" r
JOIN "iam"."permissions" p
    ON p."code" = 'SYSTEM_SETTINGS_MANAGE'
WHERE r."code" = 'ADMIN'
  AND r."is_active"
  AND p."is_active"
  AND NOT EXISTS (
      SELECT 1
      FROM "iam"."role_permissions" existing
      WHERE existing."role_id" = r."id"
        AND existing."permission_id" = p."id"
  );
