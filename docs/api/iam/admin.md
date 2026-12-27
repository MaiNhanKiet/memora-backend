# IAM Admin APIs

Contract of the V3 IAM admin routes. Source: [iam-v3-auth.md](../../plans/active/iam-v3-auth.md) sections 2, 3.5 and 3.6. The RBAC v1 version of this page (IAM-ADM-01 to IAM-ADM-14) is in the Git history of this file.

Owner: `iam-service` for rules and the `iam` tables. HTTP owner: `api-gateway`. Main Flow: N/A.

## Shared rules

- Prefix: `/api/v1`. Success envelope: `{ statusCode, message, data, meta? }`.
- Every route needs a verified access token. The actor is that token's user. A body or header `userId`, `actorId` or `x-actor-*` is never the actor.
- `CheckPermissions` is ALL. A route that accepts either of two codes uses `RequireAnyPermissions`. There is no ADMIN wildcard.
- A path id that is not a UUID is 400. An unknown user, role or permission is 404.
- `status` is `ACTIVE | INACTIVE | LOCKED`. `accountType` is `GUEST | REGISTERED`.
- No response contains the full phone, `passwordHash` or `googleSub`. Only provisioning and password reset return a password: once, only when IAM generated it, with `Cache-Control: no-store`. Never log it.
- Every write goes to the audit log through the `platform-audit` queue. Read it with `GET /admin/audit-logs?entityType=…&entityId=…` (`audit.read`).

User item:

```json
{
  "id": "uuid", "fullName": "…", "accountType": "REGISTERED", "status": "ACTIVE",
  "email": "a@example.test", "emailVerifiedAt": "ISO",
  "phoneMasked": "+84******678", "phoneVerifiedAt": "ISO",
  "hasPassword": true, "googleLinked": false, "roleCodes": ["MANAGER"],
  "lastLoginAt": "ISO", "createdAt": "ISO", "updatedAt": "ISO"
}
```

`email`, `emailVerifiedAt`, `phoneMasked`, `phoneVerifiedAt` and `lastLoginAt` are omitted when empty.

## Users

| API | Permission | Request | Success `data` | Errors besides 400, 401, 403 |
|---|---|---|---|---|
| `GET /admin/users` | `user.manage` | Query `page` (1), `limit` (10, max 100), `status`, `q` (2-100 chars; email, name or phone), `accountType`, `isStaff`, `roleCode` | 200, user items and pagination `meta` | |
| `GET /admin/users/{userId}` | `user.manage` | | 200, user item | 404 |
| `POST /admin/users` | `user.manage` AND `role.manage` | `{ email, fullName, roleCode, password? }`; `CUSTOMER` is refused | 201 `{ userId, email, status, roleCode, initialPassword? }` | 403 `ADMIN_ROLE_REQUIRED`, 404 role, 409 email in use |
| `PATCH /admin/users/{userId}` | `user.manage` | `{ fullName?, email? }`, at least one; `null` is refused | 200, user item | 403 `CANNOT_MANAGE_OWN_ACCOUNT`, 403 `ADMIN_ROLE_REQUIRED`, 404, 409 `STAFF_ACCOUNT_REQUIRED`, 409 email in use |
| `PATCH /admin/users/{userId}/status` | `user.manage` | `{ status, expectedStatus? }` | 200 `{ userId, status }` | 403 `CANNOT_MANAGE_OWN_ACCOUNT`, 403 `ADMIN_ROLE_REQUIRED`, 404, 409 `STATUS_CHANGED:<status>`, 409 `LAST_ACTIVE_ADMIN` |
| `POST /admin/users/{userId}/password/reset` | `user.manage` | Optional `{ password? }` | 200 `{ userId, temporaryPassword? }` | 403 `CANNOT_MANAGE_OWN_ACCOUNT`, 403 `ADMIN_ROLE_REQUIRED`, 404, 409 `STAFF_ACCOUNT_REQUIRED` |
| `GET /admin/users/{userId}/authorization` | `user.manage` | | 200 `{ userId, status, accountType, roleCodes, roles: [{ code, name }], permissionCodes }` | 404 |
| `POST /admin/users/{userId}/roles` | `role.manage` | `{ roleCode }` | 201 `{ userId, roleCode }` | 403 `ADMIN_ROLE_REQUIRED`, 403 `CUSTOMER_ROLE_NOT_MANUAL`, 404, 409 already assigned, 409 `GUEST_CANNOT_HAVE_ROLE` |
| `DELETE /admin/users/{userId}/roles/{roleCode}` | `role.manage` | No body | 200 `{ userId, roleCode }` | 403 `ADMIN_ROLE_REQUIRED`, 403 `CUSTOMER_ROLE_NOT_MANUAL`, 403 `CANNOT_REVOKE_OWN_ROLE`, 404 the user lacks the role, 409 `LAST_ACTIVE_ADMIN` |

- `isStaff=true` means "has a role other than CUSTOMER", `false` means "has none". V3 keeps no revoked role rows, so there is no "former staff" filter: set a leaver to `INACTIVE` and keep the role.
- `roleCode` lists the users who hold that role. It combines with the other filters. An unknown role code is 400.
- `password` (create and reset): 8 to 128 characters with an upper-case letter, a digit and a special character. When it is sent, the answer has no `initialPassword` or `temporaryPassword`.
- `PATCH /admin/users/{userId}` is for staff only: customers edit their own profile with `PATCH /me`. A new email counts as verified, ends every session and kills the open password-reset link. The phone cannot be changed here.
- Status, password reset and `PATCH` never apply to the caller's own account. Use `PATCH /me` and `POST /auth/password/change`.
- `INACTIVE`, `LOCKED`, a password reset and a new email end every session at once: IAM revokes the refresh sessions, and `ValidateAccessToken` refuses their access tokens on the next request. `INACTIVE` and `LOCKED` also make `authorization` return empty arrays.
- Setting `ACTIVE` does not create a session.
- A provisioned account is `REGISTERED`, `ACTIVE` and has a verified email. The user changes the password later with `POST /auth/password/change`; nothing forces that change.

## Roles and permissions

| API | Permission | Request | Success `data` | Errors besides 400, 401, 403 |
|---|---|---|---|---|
| `GET /admin/roles` | `user.manage` OR `role.manage` | | 200 `{ code, name, description? }[]` | |
| `GET /admin/roles/{roleCode}/permissions` | `role.manage` | | 200 `{ roleCode, permissionCodes }` | 404 |
| `POST /admin/roles/{roleCode}/permissions` | `role.manage` | `{ permissionCode }` | 201 `{ roleCode, permissionCode }` | 404, 409 already granted, 409 `CUSTOMER_PERMISSION_FORBIDDEN:<code>` |
| `DELETE /admin/roles/{roleCode}/permissions/{permissionCode}` | `role.manage` | | 200 `{ roleCode, permissionCode }` | 404, 409 `ADMIN_PERMISSION_PROTECTED:<code>` |
| `GET /admin/permissions` | `role.manage` | | 200 `{ code, description? }[]` (24 V3 codes) | |

Roles and permission codes are system data written by the seed. No API creates, renames or deletes them. Codes and default grants: [iam-permission-matrix.md](../../architecture/iam-permission-matrix.md).

## Removed with V3

- `GET /admin/users/{userId}/roles`: use `authorization` (`roles`).
- `POST /admin/users/{userId}/roles/{roleCode}/revoke`: now `DELETE /admin/users/{userId}/roles/{roleCode}`.
- `GET /admin/users/{userId}/security-audit-events`: use `GET /admin/audit-logs`.
