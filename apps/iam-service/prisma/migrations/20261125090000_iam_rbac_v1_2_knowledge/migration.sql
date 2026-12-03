-- RBAC v1.2 (user-approved 2026-11-25, D-AI-04): permission KNOWLEDGE_MANAGE for MANAGER
-- (consultation knowledge documents, Experience platform). Data-only, idempotent, no DDL.
-- Source of truth: libs/contracts/src/iam/permissions.ts (PERMISSION_DEFINITIONS,
-- RBAC_V1_ROLE_PERMISSIONS). Keep names and descriptions identical.
--
-- Safety:
-- - An existing permission row is never updated or re-activated (ON CONFLICT DO NOTHING).
-- - The grant is added only when the MANAGER role and the permission are both active,
--   and only if the pair is missing. No other grant is touched.
-- - On a fresh database (roles not seeded yet) only the permission row is inserted.
--   The RBAC v1 bootstrap then adds the grant from the catalog.
-- Rollback (only if no API depends on it yet):
--   DELETE FROM "iam"."role_permissions" rp USING "iam"."permissions" p
--     WHERE rp."permission_id" = p."id" AND p."code" = 'KNOWLEDGE_MANAGE';
--   DELETE FROM "iam"."permissions" WHERE "code" = 'KNOWLEDGE_MANAGE';

INSERT INTO "iam"."permissions" ("code", "name", "description", "is_active")
VALUES
    (
        'KNOWLEDGE_MANAGE',
        'Manage consultation knowledge',
        'Upload, review, activate, deactivate and re-index AI consultation knowledge documents.',
        true
    )
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "iam"."role_permissions" ("role_id", "permission_id", "granted_by_user_id")
SELECT r."id", p."id", NULL
FROM "iam"."roles" r
JOIN "iam"."permissions" p
    ON p."code" = 'KNOWLEDGE_MANAGE'
WHERE r."code" = 'MANAGER'
  AND r."is_active"
  AND p."is_active"
  AND NOT EXISTS (
      SELECT 1
      FROM "iam"."role_permissions" existing
      WHERE existing."role_id" = r."id"
        AND existing."permission_id" = p."id"
  );
