# MEMORA IAM — RBAC v1 permission matrix

- **Approval:** `APPROVED` by MEMORA user on **2026-10-15**. v1.1 `APPROVED` on **2026-11-13** (D-P-01, `docs/plans/archive/operations-personalization.md`). v1.2 `APPROVED` on **2026-11-25** (D-AI-04, `docs/plans/archive/experience-lightrag-consultation.md`). v1.3 `APPROVED` on **2026-12-03** (permissions that replace role-name checks on Gateway routes). v1.5 `APPROVED` by the Leader on **2026-12-09** (B3/B8, `docs/plans/archive/business-decisions-1209.md` WP3: `SYSTEM_SETTINGS_MANAGE` for `ADMIN` only). v1.6 `APPROVED` by the user on **2026-12-09** (T7, `docs/plans/archive/memory-templates.md`: `MEMORY_TEMPLATE_MANAGE` for `ADMIN` only).
- **Current totals (v1.6):** 6 roles, 55 permissions, 60 mappings. The older `rbac-v1.approved.json` spec (45/48) is not in the repository; `permissions.ts` is the source.
- **Runtime registry:** `libs/contracts/src/iam/permissions.ts`.
- **Marker key:** `MEMORA_RBAC_V1_2026_10_15`.

Codes besides `DESIGN_REVIEW`, `FINAL_QC`, and `LASER_OPERATE` are **user-approved v1 technical names**. They are not historical names certified by original Main Flow trackers; those three also appear in the DB Tracker.

Sensitive mappings approved in v1:

- `JEWELER` → `LASER_OPERATE`
- `MANAGER` and `STORE_STAFF` → `CLAIM_SERVICE_QUOTE_MANAGE`

There is **no ADMIN wildcard**. ADMIN has nine explicit grants. `IAM_SECURITY_AUDIT_READ` was added on 2026-10-20, `SYSTEM_SETTINGS_MANAGE` and `MEMORY_TEMPLATE_MANAGE` on 2026-12-09.

## Roles (6)

| Code | Public signup |
|---|---|
| `CUSTOMER` | Yes (only this role) |
| `STORE_STAFF` | No |
| `MANAGER` | No |
| `JEWELER` | No |
| `DELIVERY_STAFF` | No |
| `ADMIN` | No |

Existing role UUIDs must not be recreated. Seed inserts missing roles/permissions only.

v1.1 adds `CUSTOMER` → `CONSENT_MANAGE_OWN` and `CUSTOMER` → `DESIGN_CHANGE_REQUEST_OWN`. Existing databases get them from IAM migration `20261113090000_iam_rbac_v1_1_personalization`, which is idempotent and does not re-activate or touch other rows. v1.2 adds `MANAGER` → `KNOWLEDGE_MANAGE` (consultation knowledge documents: upload, activate, deactivate, re-index; the same Manager may upload and activate, no separation of duties). Existing databases get it from IAM migration `20261125090000_iam_rbac_v1_2_knowledge`, which is idempotent in the same way. The marker key stays `MEMORA_RBAC_V1_2026_10_15`. v1.3 adds `STORE_STAFF` → `PICKUP_HANDOVER` (store pickup counter; `DELIVERY_STAFF` keeps `HANDOVER_RECORD`/`RECIPIENT_VERIFY` for deliveries but not the counter routes), `MANAGER` → `INVENTORY_MANAGE` and `PRICING_MANAGE`, and `STORE_STAFF`, `MANAGER` → `ORDER_MANAGE_OPERATIONS`. `ADMIN` deliberately gets none of them: it is the IAM administrator and no longer reaches the inventory, pricing and admin order routes. Existing databases get them from IAM migration `20261203090000_iam_rbac_v1_3_operations_admin`, idempotent in the same way. A database that already holds a v1 marker reports a checksum mismatch in the bootstrap dry-run; that is expected, and the migration has already applied the delta. v1.5 adds `ADMIN` → `SYSTEM_SETTINGS_MANAGE` (change the central system configurations through `PUT /api/v1/admin/system-configurations/{key}`; reading them through `GET /api/v1/admin/system-configurations` and `GET /api/v1/admin/system-configurations/{key}/history` also accepts `DELIVERY_ASSIGN`, so Managers can read but not change. These replaced `/api/v1/admin/operational-settings` on 2026-12-10). Existing databases get it from IAM migration `20261209150000_iam_rbac_v1_5_system_settings`, idempotent in the same way. v1.6 adds `ADMIN` → `MEMORY_TEMPLATE_MANAGE` (the Digital Memory template catalog through `/api/v1/admin/memory/templates`). Existing databases get it from IAM migration `20261210130000_iam_rbac_v1_6_memory_templates`, idempotent in the same way. An Admin token issued before the migration lacks the permission until the Admin signs in again.

## Grants (60)

### CUSTOMER (15)

`CART_MANAGE_OWN`, `ORDER_CREATE`, `ORDER_READ_OWN`, `ORDER_FINAL_CONFIRM`, `ORDER_CANCEL_REQUEST_OWN`, `DESIGN_SUBMIT_OWN`, `DESIGN_CHANGE_REQUEST_OWN`, `SOURCE_AUDIO_UPLOAD_OWN`, `CONSENT_MANAGE_OWN`, `FULFILLMENT_PREFERENCE_UPDATE_OWN`, `CLAIM_SUBMIT_OWN`, `DATA_RIGHTS_REQUEST_OWN`, `MEMORY_MANAGE_OWN`, `MEMORY_SHARE_OWN`, `MEMORY_REVOKE_SHARE_OWN`

### STORE_STAFF (10)

`ORDER_READ_OPERATIONS`, `SOURCE_CAPTURE`, `DELIVERY_DISPATCH`, `RECIPIENT_VERIFY`, `HANDOVER_RECORD`, `CLAIM_CREATE_ON_BEHALF`, `CLAIM_INTAKE`, `CLAIM_SERVICE_QUOTE_MANAGE`, `PICKUP_HANDOVER`, `ORDER_MANAGE_OPERATIONS`

### MANAGER (20)

`CATALOG_TEMPLATE_MANAGE`, `CATALOG_VARIANT_MANAGE`, `CATALOG_OPTION_MANAGE`, `INVENTORY_ALLOCATE`, `ORDER_READ_OPERATIONS`, `DESIGN_REVIEW`, `DESIGN_CHANGE_APPROVE`, `PRODUCTION_PLAN`, `PRODUCTION_ASSIGN`, `FINAL_QC`, `PRODUCTION_DISPOSITION`, `PRODUCTION_EXCEPTION_APPROVE`, `DELIVERY_ASSIGN`, `DELIVERY_REASSIGN`, `CLAIM_DECIDE`, `CLAIM_SERVICE_QUOTE_MANAGE`, `KNOWLEDGE_MANAGE`, `INVENTORY_MANAGE`, `PRICING_MANAGE`, `ORDER_MANAGE_OPERATIONS`

### JEWELER (2)

`PRODUCTION_STEP_EXECUTE`, `LASER_OPERATE`

### DELIVERY_STAFF (4)

`DELIVERY_ACCEPT`, `DELIVERY_UPDATE`, `RECIPIENT_VERIFY`, `HANDOVER_RECORD`

### ADMIN (9)

`IAM_USER_READ`, `IAM_USER_PROVISION`, `IAM_USER_STATUS_MANAGE`, `IAM_USER_ROLE_ASSIGN`, `IAM_RBAC_MANAGE`, `IAM_SECURITY_AUDIT_READ`, `DATA_RIGHTS_PROCESS`, `SYSTEM_SETTINGS_MANAGE`, `MEMORY_TEMPLATE_MANAGE`

`ORDER_READ_OPERATIONS`, `ORDER_MANAGE_OPERATIONS`, `CLAIM_SERVICE_QUOTE_MANAGE`, `RECIPIENT_VERIFY`, and `HANDOVER_RECORD` are granted to more than one role (60 mappings of 55 distinct codes).

## Role assignment policy

Decided 2026-12-07 (G02c). Enforced in `apps/iam-service/src/application/admin/user-role-admin.service.ts` and `iam-admin-policy.service.ts`, whoever holds `IAM_USER_ROLE_ASSIGN` (or the revoke permission):

- Only a caller with an active `ADMIN` role may assign or revoke `ADMIN` (403 `ADMIN_ROLE_REQUIRED`).
- `CUSTOMER` is never assigned or revoked by hand. It comes from registration (403 `CUSTOMER_ROLE_NOT_MANUAL`).
- A caller cannot revoke a role of their own account (403 `CANNOT_REVOKE_OWN_ROLE`).
- The system always keeps at least one active `ADMIN`. Revoking the `ADMIN` role of, or deactivating, the last active ADMIN is refused (409 `LAST_ACTIVE_ADMIN`). The check runs under the same advisory lock as before, so two concurrent requests cannot both pass.

## Permission catalog (55)

The **Business source** column cites the legacy six-flow numbering (for example `MF05-15`, `MF06-02`) used when RBAC v1 was approved. Map it to the current MF01–MF04 with [memora-backend-4-service.md](memora-backend-4-service.md) section 4.0. The citations are kept as recorded.

| Domain | Code | Name | Business source |
|---|---|---|---|
| IAM | `IAM_USER_READ` | Read user accounts | IAM admin extension; user-approved RBAC v1 |
| IAM | `IAM_USER_PROVISION` | Provision staff accounts | IAM admin extension; user-approved RBAC v1 |
| IAM | `IAM_USER_STATUS_MANAGE` | Manage user status | IAM admin extension; user-approved RBAC v1 |
| IAM | `IAM_USER_ROLE_ASSIGN` | Assign user roles | IAM admin extension; user-approved RBAC v1 |
| IAM | `IAM_RBAC_MANAGE` | Manage RBAC mappings | IAM admin extension; user-approved RBAC v1 |
| IAM | `IAM_SECURITY_AUDIT_READ` | Read security audit events | IAM admin extension; user-approved 2026-10-20 |
| CATALOG_INVENTORY | `CATALOG_TEMPLATE_MANAGE` | Manage ring templates | MF01-07; user-approved RBAC v1 |
| CATALOG_INVENTORY | `CATALOG_VARIANT_MANAGE` | Manage template variants | MF01-08; MF04-19; user-approved RBAC v1 |
| CATALOG_INVENTORY | `CATALOG_OPTION_MANAGE` | Manage catalog options | MF01-07; user-approved RBAC v1 |
| CATALOG_INVENTORY | `INVENTORY_ALLOCATE` | Allocate inventory | MF04-03; user-approved RBAC v1 |
| CATALOG_INVENTORY | `INVENTORY_MANAGE` | Manage inventory stock | BM04 F-05; inventory admin APIs; user-approved RBAC v1.3 |
| CATALOG_INVENTORY | `PRICING_MANAGE` | Manage pricing | BM04 F-01, F-03; pricing admin APIs; user-approved RBAC v1.3 |
| ORDERING_DESIGN | `CART_MANAGE_OWN` | Manage own cart | MF01-13 to MF01-20; user-approved RBAC v1 |
| ORDERING_DESIGN | `ORDER_CREATE` | Create order | MF01-22; MF02-01; user-approved RBAC v1 |
| ORDERING_DESIGN | `ORDER_READ_OWN` | Read own orders | MF02-19 to MF02-20; user-approved RBAC v1 |
| ORDERING_DESIGN | `ORDER_READ_OPERATIONS` | Read operational orders | MF02; MF05; user-approved RBAC v1 |
| ORDERING_DESIGN | `ORDER_MANAGE_OPERATIONS` | Manage orders in operations | MF02-S02 to MF02-S05; MF04-S07; user-approved RBAC v1.3 |
| ORDERING_DESIGN | `ORDER_FINAL_CONFIRM` | Confirm own final quote | MF03-08; user-approved RBAC v1 |
| ORDERING_DESIGN | `ORDER_CANCEL_REQUEST_OWN` | Request own order cancellation | MF03-14; user-approved RBAC v1 |
| ORDERING_DESIGN | `DESIGN_SUBMIT_OWN` | Submit own design for review | MF02-15 to MF02-17; MF03-01; user-approved RBAC v1 |
| ORDERING_DESIGN | `DESIGN_REVIEW` | Review submitted design | MF03-02 to MF03-03; code appears in DB Tracker; user-approved RBAC v1 |
| ORDERING_DESIGN | `DESIGN_CHANGE_APPROVE` | Approve design change | MF03-05 to MF03-06; user-approved RBAC v1. **Chưa route nào dùng từ 09/12** (gỡ PERSO-025, luồng V1/V2); giữ trong danh mục theo quyết định 09/12 |
| ORDERING_DESIGN | `DESIGN_CHANGE_REQUEST_OWN` | Request change to own design | BM04 WF-02 F-12; PERSO-023; D-P-01; user-approved RBAC v1.1. **Chưa route nào dùng từ 09/12** (gỡ PERSO-023, khách mở bản sửa bằng quyền chủ đơn); giữ trong danh mục theo quyết định 09/12 |
| PERSONALIZATION | `SOURCE_CAPTURE` | Capture fingerprint at store | MF02-07; user-approved RBAC v1 |
| PERSONALIZATION | `SOURCE_AUDIO_UPLOAD_OWN` | Upload own audio | MF02-09 to MF02-10; user-approved RBAC v1 |
| PERSONALIZATION | `CONSENT_MANAGE_OWN` | Manage own personalization consent | BM04 WF-01 F-02/F-13; PERSO-001..003; D-P-01; user-approved RBAC v1.1 |
| PRODUCTION | `PRODUCTION_PLAN` | Plan production | MF04-01 to MF04-03; user-approved RBAC v1 |
| PRODUCTION | `PRODUCTION_ASSIGN` | Assign production work | MF04-17; user-approved RBAC v1 |
| PRODUCTION | `PRODUCTION_STEP_EXECUTE` | Execute assigned production step | MF04-06; MF04-17; user-approved RBAC v1 |
| PRODUCTION | `LASER_OPERATE` | Operate laser | MF04-08; MF04-17; code appears in DB Tracker; user-approved RBAC v1 |
| PRODUCTION | `FINAL_QC` | Record final QC | MF04-11 to MF04-13; code appears in DB Tracker; user-approved RBAC v1 |
| PRODUCTION | `PRODUCTION_DISPOSITION` | Decide production disposition | MF04-13; MF04-16; user-approved RBAC v1 |
| PRODUCTION | `PRODUCTION_EXCEPTION_APPROVE` | Approve production exception | MF04-06; user-approved RBAC v1 |
| FULFILLMENT | `FULFILLMENT_PREFERENCE_UPDATE_OWN` | Update own fulfillment preferences | MF05-04; MF05-17; user-approved RBAC v1 |
| FULFILLMENT | `DELIVERY_ASSIGN` | Assign delivery staff | MF05-15; user-approved RBAC v1 |
| FULFILLMENT | `DELIVERY_REASSIGN` | Reassign delivery staff | MF05-15; user-approved RBAC v1 |
| FULFILLMENT | `DELIVERY_ACCEPT` | Accept delivery task | MF05-15; user-approved RBAC v1 |
| FULFILLMENT | `DELIVERY_UPDATE` | Update delivery task | MF05-15 to MF05-16; user-approved RBAC v1 |
| FULFILLMENT | `PICKUP_HANDOVER` | Run store pickup handover | MF03-S05 to MF03-S08; user-approved RBAC v1.3 |
| FULFILLMENT | `DELIVERY_DISPATCH` | Dispatch delivery package | MF05-16; user-approved RBAC v1 |
| FULFILLMENT | `RECIPIENT_VERIFY` | Verify recipient | MF05-05; MF05-18; user-approved RBAC v1 |
| FULFILLMENT | `HANDOVER_RECORD` | Record handover | MF05-06; MF05-16; user-approved RBAC v1 |
| AFTER_SALES_PRIVACY | `CLAIM_SUBMIT_OWN` | Submit own claim | MF06-02; user-approved RBAC v1 |
| AFTER_SALES_PRIVACY | `CLAIM_CREATE_ON_BEHALF` | Create claim on behalf of customer | MF06-02; user-approved RBAC v1 |
| AFTER_SALES_PRIVACY | `CLAIM_INTAKE` | Intake after-sales item | MF06-07; user-approved RBAC v1 |
| AFTER_SALES_PRIVACY | `CLAIM_DECIDE` | Decide after-sales claim | MF06-08; user-approved RBAC v1 |
| AFTER_SALES_PRIVACY | `CLAIM_SERVICE_QUOTE_MANAGE` | Manage service quote | MF04-S04 and backlog 4.7; Manager and Store Staff |
| AFTER_SALES_PRIVACY | `DATA_RIGHTS_REQUEST_OWN` | Request personal data rights | MF06-06; user-approved RBAC v1 |
| AFTER_SALES_PRIVACY | `DATA_RIGHTS_PROCESS` | Process data rights request | MF06-06; user-approved RBAC v1 |
| MEMORY | `MEMORY_MANAGE_OWN` | Manage own memory | MF05-09 to MF05-12; user-approved RBAC v1 |
| MEMORY | `MEMORY_SHARE_OWN` | Share own memory | MF05-12; MF05-21 to MF05-23; user-approved RBAC v1 |
| MEMORY | `MEMORY_REVOKE_SHARE_OWN` | Revoke own memory share | MF05-12; MF05-22; user-approved RBAC v1 |
| MEMORY | `MEMORY_TEMPLATE_MANAGE` | Manage memory templates | T7 in docs/plans/archive/memory-templates.md (2026-12-09); user-approved RBAC v1.6 |
| PLATFORM | `KNOWLEDGE_MANAGE` | Manage consultation knowledge | BM04 F-11; KNOW-001..007; D-AI-04; user-approved RBAC v1.2 |
| PLATFORM | `SYSTEM_SETTINGS_MANAGE` | Manage system settings | B3, B8 Leader decisions 2026-12-09 (business-decisions-1209.md WP3); user-approved RBAC v1.5 |

## IAM CheckPermissions vs contextual authorization

IAM `CheckPermissions` is **ALL** of the requested **active** permissions granted through **active** roles and **non-revoked** `user_roles`. Unknown/inactive codes deny. `CheckRoles` remains **ANY**. LOCKED/DISABLED accounts receive no roles/permissions. Fail closed if IAM/Postgres is unavailable.

RBAC is **not** resource ownership. Future owning services must still enforce:

- Customer/guest: `customer_identities.id` is the ownership principal. Do not treat email match or unlinked `userId` as ownership. Guest OTP is not a fake CUSTOMER JWT.
- `LASER_OPERATE`: active `LASER_ENGRAVING` skill at required level, current assigned jeweler, eligible Work Order, approved Production Package.
- `FINAL_QC`: Manager plus separation of duties (no self-QC) in Production Service.
- `SOURCE_CAPTURE`: P1 + consent + staff + device + capture session; no remote customer fingerprint upload.
- Delivery mutations: assigned task, valid state, custody chain. Store and Delivery record handover in their own scopes.
- Memory: owner identity, entitlement, access-grant/PIN.
- `DATA_RIGHTS_PROCESS`: verified data-subject request. ADMIN does not override resource ownership.

## Data operations

| Operation | Writes `role_permissions`? | Idempotency |
|---|---|---|
| `npm run prisma:iam:seed` | No | Inserts missing permissions by `code`; never rewrites UUIDs, never reactivates disabled rows, never overwrites metadata |
| `npm run iam:rbac-v1:dry-run` | No | Read-only comparison |
| `npm run iam:rbac-v1:apply` | Yes, first successful run only | Durable row in `iam.rbac_bootstrap_executions`; later apply does not restore deleted grants |

Apply is refused for `NODE_ENV=production` and non-localhost database hosts. Unexpected existing mappings fail apply for human review; they are not deleted and not treated as approved.
