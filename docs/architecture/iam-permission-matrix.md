# MEMORA IAM permission matrix (V3)

- **Approval:** the 23 codes and their role mapping come from `MEMORA_V3_IAM_FINAL.md` section 5 (2026-12-27). `audit.read` for `ADMIN` was approved with [the IAM V3 plan](../plans/active/iam-v3-auth.md) on the same day.
- **Totals:** 6 roles, 24 permissions, 27 grants.
- **Source of truth:** `libs/contracts/src/iam/permissions.ts`. The IAM seed writes exactly that list. After the first seed the database is the truth for grants: an Admin can change them through `/api/v1/admin/roles/{roleCode}/permissions`.
- RBAC v1 (55 codes) belongs to the old `memora` database. Its matrix is in the Git history of this file.

There is **no ADMIN wildcard**. A permission says what a person may do; it never replaces the ownership and state checks of the owning service.

## Roles and default grants

| Role | Public signup | Permissions |
|---|---|---|
| `CUSTOMER` | Yes (only this role) | `quote.request`, `order.create`, `source.manage` |
| `STORE_STAFF` | No | `fingerprint.capture`, `store.handover`, `order.read`, `claim.intake` |
| `MANAGER` | No | `quote.approve`, `production.qc`, `order.manage`, `inventory.manage`, `production.assign`, `delivery.manage`, `claim.manage`, `catalog.manage`, `price.manage`, `knowledge.manage`, `order.read`, `claim.intake` |
| `JEWELER` | No | `quote.assess`, `production.execute` |
| `DELIVERY_STAFF` | No | `delivery.execute` |
| `ADMIN` | No | `user.manage`, `role.manage`, `setting.manage`, `knowledge.manage`, `audit.read` |

A guest (`users.account_type = GUEST`) has no role and no JWT. Guest routes check the guest access or guest session token instead.

## Permission catalog

| Code | Meaning | Roles |
|---|---|---|
| `quote.request` | Gửi yêu cầu báo giá | `CUSTOMER` |
| `order.create` | Đặt hàng | `CUSTOMER` |
| `source.manage` | Quản lý My SRC | `CUSTOMER` |
| `quote.assess` | Kiểm tra khả thi | `JEWELER` |
| `production.execute` | Sản xuất | `JEWELER` |
| `quote.approve` | Duyệt báo giá | `MANAGER` |
| `production.qc` | Kiểm tra QC | `MANAGER` |
| `order.manage` | Quản lý đơn | `MANAGER` |
| `fingerprint.capture` | Thu vân tay | `STORE_STAFF` |
| `delivery.execute` | Giao hàng | `DELIVERY_STAFF` |
| `user.manage` | Quản lý user | `ADMIN` |
| `role.manage` | Quản lý phân quyền | `ADMIN` |
| `inventory.manage` | Nhập kho, giữ vật tư, đặt phôi xưởng | `MANAGER` |
| `production.assign` | Giao việc cho Jeweler | `MANAGER` |
| `delivery.manage` | Quản lý lịch và chuyến giao | `MANAGER` |
| `store.handover` | Bàn giao nhẫn tại cửa hàng | `STORE_STAFF` |
| `claim.manage` | Quản lý bảo hành, bảo trì, đổi trả | `MANAGER` |
| `catalog.manage` | Quản lý mẫu nhẫn, phôi, đá | `MANAGER` |
| `price.manage` | Quản lý bảng giá | `MANAGER` |
| `setting.manage` | Sửa cấu hình hệ thống | `ADMIN` |
| `knowledge.manage` | Quản lý tài liệu cho chatbot | `MANAGER`, `ADMIN` |
| `order.read` | Xem đơn, thanh toán, tiến độ | `STORE_STAFF`, `MANAGER` |
| `claim.intake` | Tiếp nhận yêu cầu sau bán tại cửa hàng | `STORE_STAFF`, `MANAGER` |
| `audit.read` | Xem nhật ký hệ thống | `ADMIN` |

## Old names (temporary)

Routes of Commerce, Operations and Experience still use the RBAC v1 names. `libs/contracts/src/iam/legacy-permissions.ts` maps each one to its V3 code. Every domain drops its own names in its V3 step, and the file goes with the last one. New code uses only V3 names.

| V3 code | Old names that map to it |
|---|---|
| `order.create` | `CART_MANAGE_OWN`, `ORDER_CREATE`, `ORDER_READ_OWN`, `ORDER_FINAL_CONFIRM`, `ORDER_CANCEL_REQUEST_OWN`, `FULFILLMENT_PREFERENCE_UPDATE_OWN`, `CLAIM_SUBMIT_OWN`, `DATA_RIGHTS_REQUEST_OWN`, `MEMORY_MANAGE_OWN`, `MEMORY_SHARE_OWN`, `MEMORY_REVOKE_SHARE_OWN` |
| `source.manage` | `DESIGN_SUBMIT_OWN`, `DESIGN_CHANGE_REQUEST_OWN`, `SOURCE_AUDIO_UPLOAD_OWN`, `CONSENT_MANAGE_OWN` |
| `production.execute` | `PRODUCTION_STEP_EXECUTE`, `LASER_OPERATE` |
| `quote.approve` | `DESIGN_REVIEW`, `DESIGN_CHANGE_APPROVE` |
| `production.qc` | `FINAL_QC`, `PRODUCTION_DISPOSITION` |
| `order.manage` | `ORDER_MANAGE_OPERATIONS` |
| `fingerprint.capture` | `SOURCE_CAPTURE` |
| `delivery.execute` | `DELIVERY_ACCEPT`, `DELIVERY_UPDATE`, `RECIPIENT_VERIFY`, `HANDOVER_RECORD` |
| `user.manage` | `IAM_USER_READ`, `IAM_USER_PROVISION`, `IAM_USER_STATUS_MANAGE`, `DATA_RIGHTS_PROCESS` |
| `role.manage` | `IAM_USER_ROLE_ASSIGN`, `IAM_RBAC_MANAGE` |
| `inventory.manage` | `INVENTORY_ALLOCATE`, `INVENTORY_MANAGE` |
| `production.assign` | `PRODUCTION_PLAN`, `PRODUCTION_ASSIGN`, `PRODUCTION_EXCEPTION_APPROVE` |
| `delivery.manage` | `DELIVERY_ASSIGN`, `DELIVERY_REASSIGN`, `DELIVERY_DISPATCH` |
| `store.handover` | `PICKUP_HANDOVER` |
| `claim.manage` | `CLAIM_DECIDE`, `CLAIM_SERVICE_QUOTE_MANAGE` |
| `catalog.manage` | `CATALOG_TEMPLATE_MANAGE`, `CATALOG_VARIANT_MANAGE`, `CATALOG_OPTION_MANAGE` |
| `price.manage` | `PRICING_MANAGE` |
| `setting.manage` | `SYSTEM_SETTINGS_MANAGE`, `MEMORY_TEMPLATE_MANAGE` |
| `knowledge.manage` | `KNOWLEDGE_MANAGE` |
| `order.read` | `ORDER_READ_OPERATIONS` |
| `claim.intake` | `CLAIM_INTAKE`, `CLAIM_CREATE_ON_BEHALF` |
| `audit.read` | `IAM_SECURITY_AUDIT_READ` |

`quote.request` and `quote.assess` have no old name. `libs/contracts/src/iam/permissions.spec.ts` proves that no role gained an old name except where the V3 mapping adds it on purpose:

- `MANAGER`: `DELIVERY_DISPATCH`, `CLAIM_INTAKE`, `CLAIM_CREATE_ON_BEHALF`.
- `ADMIN`: `KNOWLEDGE_MANAGE`.

`STORE_STAFF` lost `ORDER_MANAGE_OPERATIONS`, `DELIVERY_DISPATCH`, `RECIPIENT_VERIFY`, `HANDOVER_RECORD` and `CLAIM_SERVICE_QUOTE_MANAGE`: V3 gives those to `MANAGER` or `DELIVERY_STAFF`. Until its domain moves to V3, `POST /api/v1/admin/payments/{refundTransactionId}/settlement-evidence` asks for `STORE_STAFF` and `ORDER_MANAGE_OPERATIONS` together, so no role can call it.

`MEMORY_TEMPLATE_MANAGE` (as `setting.manage`) and `DATA_RIGHTS_PROCESS` (as `user.manage`) are placeholders: the V3 documents leave both open, and both stay with `ADMIN`.

## Role assignment policy

Decided 2026-12-07 (G02c). Enforced in `user-role-admin.service.ts`, `user-admin.service.ts` and `iam-admin-policy.service.ts` of `apps/iam-service/src/application/admin/`, whoever holds `role.manage` or `user.manage`:

- Only a caller with an active `ADMIN` role may assign or revoke `ADMIN`, create an `ADMIN` account, or change the status, password, name or email of one (403 `ADMIN_ROLE_REQUIRED`). `user.manage` alone is not enough (extended 2026-12-27).
- `CUSTOMER` is never assigned or revoked by hand. It comes from registration (403 `CUSTOMER_ROLE_NOT_MANUAL`).
- A caller cannot revoke a role of their own account (403 `CANNOT_REVOKE_OWN_ROLE`), and cannot change their own status, password, name or email through the admin routes (403 `CANNOT_MANAGE_OWN_ACCOUNT`).
- A `GUEST` row never gets a role (409 `GUEST_CANNOT_HAVE_ROLE`).
- `CUSTOMER` can never be granted `user.manage`, `role.manage`, `audit.read`, `order.read` or `claim.intake` through the role permission API (409 `CUSTOMER_PERMISSION_FORBIDDEN:<code>`), and `ADMIN` can never lose `role.manage` there (409 `ADMIN_PERMISSION_PROTECTED:<code>`).
- The system always keeps at least one active `ADMIN`. Revoking the `ADMIN` role of the last active ADMIN, or setting that user to `INACTIVE` or `LOCKED`, is refused (409 `LAST_ACTIVE_ADMIN`). The check runs under the same advisory lock as before, so two concurrent requests cannot both pass.

## IAM CheckPermissions vs contextual authorization

IAM `CheckPermissions` needs **ALL** requested codes; `CheckRoles` needs **ANY**. Both read the current rows, not the JWT. An unknown code denies. `INACTIVE` and `LOCKED` users have no roles and no permissions. If IAM or PostgreSQL is unavailable, the answer is a denial.

The owning service must still enforce:

- Customer and guest: the owner key is `users.id`. A matching email or an unverified phone is not ownership. A guest access token is not a CUSTOMER JWT.
- `production.execute`: the assigned jeweler, the required active skill, an eligible work order.
- `production.qc`: separation of duties (no self-QC).
- `fingerprint.capture`: P1, consent, staff, device and capture session; no remote fingerprint upload.
- `delivery.execute`, `store.handover`: the assigned task, a valid state and the custody chain.
- Memory: owner, entitlement, and access grant or PIN.
- Data rights: a verified request of the data subject. ADMIN does not override ownership.

## Data operations

| Operation | Writes `role_permissions`? | Behaviour |
|---|---|---|
| `npm run prisma:iam:seed` | Only for permissions it creates in that run | Upserts 6 roles and 24 permissions by code. A grant an Admin removed never comes back. Refuses the old `memora` database. Creates no account. |
| `POST` / `DELETE /api/v1/admin/roles/{roleCode}/permissions` | Yes | One grant at a time, by a user with `role.manage`; recorded in the audit log. |
