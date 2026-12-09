-- RBAC v1.6 (user-approved 2026-12-09, T7 in docs/plans/active/memory-templates.md):
-- permission MEMORY_TEMPLATE_MANAGE for ADMIN only (manage the Digital Memory template catalog:
-- create, edit, deactivate or delete templates and upload their preview and background images).
-- Data-only, idempotent, no DDL.
-- Source of truth: libs/contracts/src/iam/permissions.ts (PERMISSION_DEFINITIONS,
-- RBAC_V1_ROLE_PERMISSIONS). Keep names and descriptions identical.
--
-- Safety:
-- - An existing permission row is never updated or re-activated (ON CONFLICT DO NOTHING).
-- - The grant is added only when the ADMIN role and the permission are both active,
--   and only if the pair is missing. No other grant is touched.
-- - On a fresh database (roles not seeded yet) only the permission row is inserted.
--   The RBAC v1 bootstrap then adds the grant from the catalog.
-- Rollout: apply before deploying the Gateway routes /admin/memory/templates;
-- until then those routes answer 403 for every caller. An Admin token issued before the
-- migration does not carry the new permission: the Admin signs in again.
-- Rollback (only if no API depends on it yet):
--   DELETE FROM "iam"."role_permissions" rp USING "iam"."permissions" p
--     WHERE rp."permission_id" = p."id" AND p."code" = 'MEMORY_TEMPLATE_MANAGE';
--   DELETE FROM "iam"."permissions" WHERE "code" = 'MEMORY_TEMPLATE_MANAGE';

INSERT INTO "iam"."permissions" ("code", "name", "description", "is_active")
VALUES
    (
        'MEMORY_TEMPLATE_MANAGE',
        'Manage memory templates',
        'Create, edit, deactivate and delete Digital Memory templates and upload their preview and background images.',
        true
    )
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "iam"."role_permissions" ("role_id", "permission_id", "granted_by_user_id")
SELECT r."id", p."id", NULL
FROM "iam"."roles" r
JOIN "iam"."permissions" p
    ON p."code" = 'MEMORY_TEMPLATE_MANAGE'
WHERE r."code" = 'ADMIN'
  AND r."is_active"
  AND p."is_active"
  AND NOT EXISTS (
      SELECT 1
      FROM "iam"."role_permissions" existing
      WHERE existing."role_id" = r."id"
        AND existing."permission_id" = p."id"
  );
