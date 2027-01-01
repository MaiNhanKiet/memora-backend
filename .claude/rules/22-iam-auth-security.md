---
description: IAM authentication, Google OAuth, sessions and RBAC trust boundaries.
paths:
  - "apps/api-gateway/src/modules/iam/**/*.ts"
  - "apps/iam-service/src/application/auth/**/*.ts"
  - "apps/iam-service/src/application/authorization/**/*.ts"
  - "libs/auth/**/*.ts"
---
# MEMORA IAM / RBAC security invariants

- IAM issues HS256 JWT, validates access tokens via gRPC, owns Argon2id and Redis refresh sessions; Gateway never receives JWT signing secret or maintains a second session store.
- Guard flow: `JwtAuthGuard` -> `RolesGuard` -> `PermissionsGuard`. `@Public()` is explicit. Roles ANY, permissions ALL. No metadata means only RBAC guard skips, not authentication.
- The V3 permission catalog lives in `libs/contracts/src/iam/permissions.ts`: 24 codes in `domain.action` form (`user.manage`) and the default grants per role. New code uses only the V3 names of `PERMISSIONS`. `legacy-permissions.ts` maps the old names to V3 codes until each domain moves (`docs/plans/active/iam-v3-auth.md` section 5); do not add a name to it. Do not fabricate extra rights or elevate ADMIN implicitly. System role code is `ADMIN`, not `ADMINISTRATOR`.
- `CheckRoles`/`CheckPermissions` consult IAM-current grants, not stale JWT role/permission claims. Resource ownership/assignment must be checked by the owning service.
- Refresh uses HttpOnly cookie, CSRF protection, Redis rotation/replay detection. Preserve grace/revocation behavior. The access JWT carries `sid` (its refresh session) and `ValidateAccessToken` refuses it once that session is revoked; a token without `sid` is refused. This needs Redis on every authenticated request: if Redis fails, deny (503 or 504), never allow.
- Google OAuth: Passport code flow + state/PKCE at Gateway, IAM independently verifies Google ID token; match by `google_sub`, not email. New accounts get CUSTOMER only; staff may not sign in with Google. No silent merge of a password account and a Google account, and no arbitrary `google_sub` HTTP login.
- Registration writes no `users` row before the email code is confirmed. A phone is optional contact data: never verified, never a key to an account, an order or a claim. There is no SMS. Never accept a phone or a user id from the body as proof.
- A guest is a `users` row with `account_type = GUEST`: no password, no role, no JWT. Its `X-Guest-Access` token is valid only while that row is still GUEST and ACTIVE. A guest profile joins an account only through the rules of `docs/plans/active/iam-v3-auth.md` section 3.4, never because of an email nobody proved, or a phone.
- Admin routes that change an account never apply to the caller's own account (`CANNOT_MANAGE_OWN_ACCOUNT`), and only an ADMIN changes an ADMIN (`ADMIN_ROLE_REQUIRED`). A password an Admin typed is never returned; a generated one is returned once with `Cache-Control: no-store`.
- IAM gRPC sensitive methods require verified `x-memora-internal-token` / configured service authentication; not a substitute for user-level authorization. Redact secrets/code/state/credentials from errors and logs.
- For auth changes, load `auth-change-review` skill and preserve local login/refresh regression tests.
