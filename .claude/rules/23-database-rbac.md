---
description: Prisma schemas/migrations/seed and IAM role-permission changes.
paths:
  - "apps/**/prisma/**/*.prisma"
  - "apps/**/prisma/**/*.ts"
  - "apps/**/prisma/migrations/**"
  - "apps/**/prisma/migrations-v3/**"
  - "apps/**/prisma.config.ts"
  - "libs/contracts/src/iam/permissions.ts"
  - "libs/contracts/src/iam/legacy-permissions.ts"
---
# Database and RBAC data changes

- Read actual Prisma 7 schema/config/migrations before planning a change. The latest MAIN FLOW Database Tracker expresses design **and approval statuses**; `To Review` is not approved DDL.
- Distinguish data: schema changes => versioned Prisma migration; system-role/permission catalogs => explicit idempotent seed; user-specific grants => authorized admin workflow, not global seed.
- Six MEMORA system roles: CUSTOMER, STORE_STAFF, MANAGER, JEWELER, DELIVERY_STAFF, ADMIN. Preserve existing IDs and human-reviewed assignments. The IAM seed upserts roles and permissions by code and writes default grants only for a permission it creates in that run, so a grant an Admin removed never comes back.
- Do not seed permissions or role_permissions from examples/proposed matrices; require an approved catalog and role-permission mapping. No hardcoded default ADMIN account.
- IAM uses the V3 schema (`docs/plans/active/iam-v3-auth.md`): 5 tables, migrations in `apps/iam-service/prisma/migrations-v3`. The old `prisma/migrations` folder is history: do not edit it and do not run it on a V3 database. V3 is a new database; never point V3 migrations or the V3 seed at the old `memora` database.
- A guest and an account are both rows of `iam.users` (`account_type` GUEST or REGISTERED), and the owner key in business data is `users.id`. Never link or merge people because of the same email. Two links are approved: a verified guest who registers with `X-Guest-Access` keeps the same row, and an account that verifies a phone held by a guest takes over that guest's data after explicit consent. Two REGISTERED accounts are never merged.
- That consented merge (`apps/iam-service/src/repositories/guest-merge.repository.ts`) is the single approved place where IAM writes tables of other services, in one transaction. A new column that points to `iam.users` for a customer must be added there. Do not copy the pattern anywhere else.
- Do not assume database-per-service or cross-domain FK policy is settled: current tracker records architecture tradeoffs. Align with approved, deployed topology; flag conflicts before altering ownership/FKs.
- Never run `migrate reset`, destructive SQL, production seed or backfill without explicit authorization, backup/recovery plan and environment check. Run `prisma migrate deploy` only when explicitly asked/deployment procedure permits.
- Use `prisma-migration-seed` skill for data/schema tasks.
