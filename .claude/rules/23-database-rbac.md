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
- Maintain guest `iam.customer_identities` ownership independently of login account. Never link accounts automatically from matching emails. Never link identities automatically from matching emails, with one approved exception (decision C, 2026-12-09, `docs/plans/archive/iam-primary-customer-identity.md`): when IAM issues a session to a CUSTOMER with no primary identity, it may attach as primary the earliest ACTIVE, email-verified, unlinked guest identity whose contact email equals the account email, only for a self-registered account (`created_by_user_id` NULL) whose email was proven by registration OTP or a Google-verified ID token; otherwise it creates a new primary identity.
- Do not assume database-per-service or cross-domain FK policy is settled: current tracker records architecture tradeoffs. Align with approved, deployed topology; flag conflicts before altering ownership/FKs.
- Never run `migrate reset`, destructive SQL, production seed or backfill without explicit authorization, backup/recovery plan and environment check. Run `prisma migrate deploy` only when explicitly asked/deployment procedure permits.
- Use `prisma-migration-seed` skill for data/schema tasks.
