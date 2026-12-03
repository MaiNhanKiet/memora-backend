-- RBAC v1.3 (user-approved 2026-12-03): permissions that replace role-name checks on Gateway routes.
--   PICKUP_HANDOVER          -> STORE_STAFF            (store pickup session, QR verify, handover)
--   INVENTORY_MANAGE         -> MANAGER                (stock receipts, certified gemstones, movements)
--   PRICING_MANAGE           -> MANAGER                (price items, price versions, pricing rules)
--   ORDER_MANAGE_OPERATIONS  -> STORE_STAFF, MANAGER   (order status, final quotes, refunds, reconcile)
-- Data-only, idempotent, no DDL.
-- Source of truth: libs/contracts/src/iam/permissions.ts (PERMISSION_DEFINITIONS,
-- RBAC_V1_ROLE_PERMISSIONS). Keep names and descriptions identical.
--
-- Safety:
-- - An existing permission row is never updated or re-activated (ON CONFLICT DO NOTHING).
-- - A grant is added only when the role and the permission are both active, and only if the
--   pair is missing. No other grant is touched.
-- - On a fresh database (roles not seeded yet) only the permission rows are inserted.
--   The RBAC v1 bootstrap then adds the grants from the catalog.
-- Rollout: apply before deploying the Gateway that requires these permissions; until then the
-- Gateway on main still checks roles and does not use them.
-- Rollback (only if no deployed API depends on them yet):
--   DELETE FROM "iam"."role_permissions" rp USING "iam"."permissions" p
--     WHERE rp."permission_id" = p."id"
--       AND p."code" IN ('PICKUP_HANDOVER', 'INVENTORY_MANAGE', 'PRICING_MANAGE', 'ORDER_MANAGE_OPERATIONS');
--   DELETE FROM "iam"."permissions"
--     WHERE "code" IN ('PICKUP_HANDOVER', 'INVENTORY_MANAGE', 'PRICING_MANAGE', 'ORDER_MANAGE_OPERATIONS');

INSERT INTO "iam"."permissions" ("code", "name", "description", "is_active")
VALUES
    (
        'PICKUP_HANDOVER',
        'Run store pickup handover',
        'Open a store pickup session, verify the recipient by QR and record the full-order handover at the counter.',
        true
    ),
    (
        'INVENTORY_MANAGE',
        'Manage inventory stock',
        'Receive ring blanks and gemstone batches, register certified gemstones, read and adjust inventory movements.',
        true
    ),
    (
        'PRICING_MANAGE',
        'Manage pricing',
        'Create price items and price versions, approve or reject price versions, create and activate pricing rules.',
        true
    ),
    (
        'ORDER_MANAGE_OPERATIONS',
        'Manage orders in operations',
        'Update order production status, draft and publish final quotes, request refunds and reconcile payments.',
        true
    )
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "iam"."role_permissions" ("role_id", "permission_id", "granted_by_user_id")
SELECT r."id", p."id", NULL
FROM (
    VALUES
        ('STORE_STAFF', 'PICKUP_HANDOVER'),
        ('MANAGER', 'INVENTORY_MANAGE'),
        ('MANAGER', 'PRICING_MANAGE'),
        ('STORE_STAFF', 'ORDER_MANAGE_OPERATIONS'),
        ('MANAGER', 'ORDER_MANAGE_OPERATIONS')
) AS grant_pair ("role_code", "permission_code")
JOIN "iam"."roles" r
    ON r."code" = grant_pair."role_code"
JOIN "iam"."permissions" p
    ON p."code" = grant_pair."permission_code"
WHERE r."is_active"
  AND p."is_active"
  AND NOT EXISTS (
      SELECT 1
      FROM "iam"."role_permissions" existing
      WHERE existing."role_id" = r."id"
        AND existing."permission_id" = p."id"
  );
