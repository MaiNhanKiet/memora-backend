---
description: Prisma schemas/migrations/seed and IAM role-permission changes.
paths:
  - "apps/**/prisma/**/*.prisma"
  - "apps/**/prisma/**/*.ts"
  - "apps/**/prisma/migrations/**"
  - "apps/**/prisma.config.ts"
  - "libs/contracts/src/iam/permissions.ts"
---
# Database and RBAC data changes

- Read actual Prisma 7 schema/config/migrations before planning a change. The latest MAIN FLOW Database Tracker expresses design **and approval statuses**; `To Review` is not approved DDL.
- Distinguish data: schema changes => versioned Prisma migration; system-role/permission catalogs => explicit idempotent seed; user-specific grants => authorized admin workflow, not global seed.
- Six MEMORA system roles: CUSTOMER, STORE_STAFF, MANAGER, JEWELER, DELIVERY_STAFF, ADMIN. Preserve existing IDs, inactive status and human-reviewed assignments; seed must not silently resurrect revoked roles/permissions.
- Do not seed permissions or role_permissions from examples/proposed matrices; require an approved catalog and role-permission mapping. No hardcoded default ADMIN account.
- Maintain guest `iam.customer_identities` ownership independently of login account. Never link accounts automatically from matching emails. Never link identities automatically from matching emails, with one approved exception (decision C, 2026-12-09, `docs/plans/archive/iam-primary-customer-identity.md`, changed 2026-12-10 by `docs/plans/archive/iam-guest-order-sync.md`): a self-registered CUSTOMER account (`created_by_user_id` NULL, email proven by registration OTP or a Google-verified ID token) with no primary identity and an ACTIVE, email-verified, unlinked guest identity with the same contact email stays pending; that guest identity becomes its primary only when the customer explicitly confirms `POST /identities/me/guest-orders/sync`. Never attach it at session issue. Any other account without a primary gets a new primary identity. Links made at session issue between 2026-12-09 and this change stay as they are.
- Do not assume database-per-service or cross-domain FK policy is settled: current tracker records architecture tradeoffs. Align with approved, deployed topology; flag conflicts before altering ownership/FKs.
- Never run `migrate reset`, destructive SQL, production seed or backfill without explicit authorization, backup/recovery plan and environment check. Run `prisma migrate deploy` only when explicitly asked/deployment procedure permits.
- Use `prisma-migration-seed` skill for data/schema tasks.
