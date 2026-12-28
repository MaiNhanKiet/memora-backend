# IAM V3: auth, guest and RBAC on `memora_v3`

- Branch: `refactor/iam-v3-auth` (from `origin/dev` b0df136a)
- Domain: `iam` (IAM service, contracts, Gateway)
- Sources: `MEMORA_V3_IAM_FINAL.md` (27/12/2026), `MEMORA_V3_SCHEMA.sql`, `docs/V3_API_AUDIT.md` sections 4.5 and 5.2
- Status: APPROVED 2026-12-27 (guest linking rules, `audit.read` for ADMIN). Changed on request the same day: three routes renamed, admin package added (API 37, chosen passwords, `roleCode` filter, sessions that end at once). 37 APIs implemented, not released.
- Considered and rejected 2026-12-27: sign-up with a required phone. A phone stays optional for an account; only a guest who asks for a quote or orders must prove one.

This plan wins over `docs/V3_API_AUDIT.md` where they differ: phone OTP is sent by Firebase on the client, so `guest/verify/request` is dropped, and `POST /me/phone/verify` and `audit.read` are new. It also replaces the `customer_identities` and guest-order-sync text in `.claude/rules/23-database-rbac.md`, which must be updated in this branch.

## 1. Scope

In: IAM Prisma schema and V3 migration, seed, repositories, services, proto, contracts, Gateway IAM module, permission catalog, `.env.example`, IAM docs and rules.

Out: business tables and code of Commerce, Operations and Experience; `platform.audit_events` (step 2 keeps the current `platform-audit` queue); web, portal and mobile clients.

V3 is a new database. Nothing is migrated from the old `memora` database, and nothing in this plan may run against it.

## 2. API list (37)

All paths are under `/api/v1`. Success envelope: `{ statusCode, message, data, meta? }`. `U` = Bearer access token, `P` = public.

| # | API | Auth | Change |
|---|---|---|---|
| 1 | `POST /auth/register` | P + optional `X-Guest-Access` | Edit |
| 2 | `POST /auth/register/confirm` | P | Edit |
| 3 | `POST /auth/register/resend` | P | Edit, renamed from `POST /auth/resend-verification` |
| 4 | `POST /auth/login` | P | Keep |
| 5 | `GET /auth/csrf` | P + refresh cookie | Keep |
| 6 | `POST /auth/refresh` | P + cookie + CSRF | Keep |
| 7 | `POST /auth/logout` | P + cookie + CSRF | Keep |
| 8 | `POST /auth/logout-all` | U | Keep |
| 9 | `POST /auth/password/change` | U | Keep |
| 10 | `POST /auth/password/forgot` | P | Keep |
| 11 | `POST /auth/password/reset` | P | Keep |
| 12 | `GET /auth/google` | P | Keep |
| 13 | `GET /auth/google/callback` | P | Keep |
| 14 | `POST /auth/google/mobile/start` | P | Keep |
| 15 | `POST /auth/google/mobile/exchange` | P | Keep |
| 16 | `POST /auth/google/link` | U | Keep |
| 17 | `DELETE /auth/google/link` | U | Keep |
| 18 | `POST /guest/sessions` | P | Renamed from `POST /identities/guest/sessions` |
| 19 | `POST /guest/phone/verify` | P + optional `X-Guest-Session` | Edit, renamed from `POST /identities/guest/verify/confirm` |
| 20 | `GET /me` | U | Edit |
| 21 | `PATCH /me` | U | Edit |
| 22 | `GET /me/permissions` | U | Edit (V3 codes) |
| 23 | `POST /me/phone/verify` | U | New |
| 24 | `GET /admin/users` | `user.manage` | Edit |
| 25 | `POST /admin/users` | `user.manage` AND `role.manage` | Edit (optional `password`) |
| 26 | `GET /admin/users/:userId` | `user.manage` | Keep |
| 27 | `GET /admin/users/:userId/authorization` | `user.manage` | Keep, plus role names |
| 28 | `POST /admin/users/:userId/roles` | `role.manage` | Keep |
| 29 | `DELETE /admin/users/:userId/roles/:roleCode` | `role.manage` | Renamed from `POST …/revoke` |
| 30 | `PATCH /admin/users/:userId/status` | `user.manage` | Edit |
| 31 | `POST /admin/users/:userId/password/reset` | `user.manage` | Edit (optional `password`) |
| 32 | `GET /admin/roles` | `user.manage` OR `role.manage` | Keep |
| 33 | `GET /admin/roles/:roleCode/permissions` | `role.manage` | Edit (V3 codes) |
| 34 | `POST /admin/roles/:roleCode/permissions` | `role.manage` | Edit (V3 codes) |
| 35 | `DELETE /admin/roles/:roleCode/permissions/:permissionCode` | `role.manage` | Edit (V3 codes) |
| 36 | `GET /admin/permissions` | `role.manage` | Edit (24 V3 codes) |
| 37 | `PATCH /admin/users/:userId` | `user.manage` | New |

Removed routes: `POST /identities/guest/verify/request`, `GET /identities/me`, `GET /identities/me/guest-orders`, `POST /identities/me/guest-orders/sync`, `POST /identities/link-account`, `GET /admin/users/:userId/roles`, `POST /admin/users/:userId/roles/:roleCode/revoke`, `GET /admin/users/:userId/security-audit-events` (use `GET /admin/audit-logs?entityType=…&entityId=…`, which now needs `audit.read`). Their RPCs, stores and services go too when nothing else uses them.

## 3. Request and response contract

Error `message` values below are stable codes. APIs marked Keep have the same request, status and response as on `dev`, except for the user object.

### 3.1. User object (`data` of `GET /me`, `data.user` of every session response)

```json
{
  "id": "uuid", "fullName": "…", "accountType": "REGISTERED", "status": "ACTIVE",
  "email": "a@example.test", "emailVerified": true, "emailVerifiedAt": "ISO",
  "phone": "+84912345678", "phoneVerified": true, "phoneVerifiedAt": "ISO",
  "hasPassword": true, "googleLinked": false,
  "lastLoginAt": "ISO", "createdAt": "ISO", "updatedAt": "ISO"
}
```

`email`, `phone` and the nullable dates are omitted when empty. `authProvider` is gone: use `hasPassword` and `googleLinked`. Never return `google_sub` or a hash.

### 3.2. Registration

- `POST /auth/register` body `{ fullName, email, password, confirmPassword, phone? }`, optional header `X-Guest-Access`.
  - `202` `{ registrationId, expiresInSeconds }`. No `users` row is written.
  - The pending registration lives in Redis under a hash of a random `registrationId`: normalized email, name, Argon2id hash, phone, guest user id, OTP digest. TTL = `IAM_EMAIL_VERIFICATION_TTL_SECONDS`.
  - Why `registrationId`: with an email-keyed pending record, someone else can register the same email last and the owner of the inbox would confirm the other person's password.
  - `409 EMAIL_ALREADY_REGISTERED` when a verified account has the email (as today). Keep the per-email send limits.
  - A valid `X-Guest-Access` binds the registration to that GUEST row; `body.phone` is then ignored. An invalid one is `401 GUEST_ACCESS_INVALID`, not silently dropped.
- `POST /auth/register/confirm` body `{ registrationId, otp }` returns `200` session, like login.
  - One transaction: create the REGISTERED row (or upgrade the same GUEST row, id unchanged, phone stays verified), set `email_verified_at`, assign CUSTOMER.
  - Upgrade locks the row and requires it to still be GUEST and ACTIVE, else `409 GUEST_PROFILE_CHANGED`.
  - `400 REGISTRATION_CODE_INVALID` for a wrong or expired code. 5 wrong codes delete the pending registration. A code works once, also under concurrent requests.
- `POST /auth/register/resend` body `{ registrationId }` returns `200` `{ expiresInSeconds }`. New code, old code stops working, same cooldown and hourly limit. `400 REGISTRATION_CODE_INVALID` for an unknown id.

### 3.3. Phone proof (Firebase)

The client gets the SMS through Firebase and sends the Firebase ID token. IAM checks it behind a port (`PHONE_PROOF_VERIFIER`):

- signature, expiry, issuer and audience for `FIREBASE_PROJECT_ID`;
- `firebase.sign_in_provider === 'phone'` and a `phone_number` claim;
- `auth_time` at most 10 minutes old;
- single use: a token that already succeeded is refused.

All of these failures are `401 PHONE_PROOF_INVALID`. Without `FIREBASE_PROJECT_ID` the answer is `503 PHONE_VERIFICATION_UNAVAILABLE` and IAM still boots. `FIREBASE_AUTH_EMULATOR_HOST` is allowed for development only: IAM must refuse to boot with it when `NODE_ENV=production`.

One shared helper normalizes phones to `+84…`: `0912345678`, `84912345678` and `+84912345678` are the same number. Every place that writes or compares a phone uses it.

- `POST /guest/phone/verify` body `{ firebaseIdToken, fullName? }`, optional header `X-Guest-Session`. `200`:
  - `{ outcome: "GUEST_VERIFIED", userId, phone, guestAccessToken, guestAccessExpiresInSeconds }`: found or created the GUEST row. `fullName` is used only on creation (default `Khách hàng`).
  - `{ outcome: "ACCOUNT_EXISTS", phone, guestSessionToken?, guestSessionExpiresAt? }`: the phone belongs to a REGISTERED account. No access token and no `userId`; a new guest session only when none was sent.
  - `403 GUEST_PROFILE_LOCKED` when the guest row is not ACTIVE.
- `POST /me/phone/verify` body `{ firebaseIdToken, mergeGuestData?: boolean }`. `200`:
  - `{ status: "VERIFIED", phone, mergedGuestData: false|true, user }`.
  - `{ status: "CONSENT_REQUIRED", phone, guestData: { orderCount, designCount } }`: a guest profile owns this phone. Nothing changed; the same token can be sent again with `mergeGuestData: true`.
  - `409 PHONE_IN_USE`: the phone is verified on another REGISTERED account. Accounts are never merged.
  - `409 CUSTOMER_ACCOUNT_REQUIRED`: a merge is needed but the caller has no CUSTOMER role.
  - `403 GUEST_PROFILE_LOCKED`: the guest row is not ACTIVE.
- `PATCH /me` body `{ fullName }` only. `phone` in the body is `400`.

### 3.4. Linking rules

| Case | Result |
|---|---|
| Verified guest registers with `X-Guest-Access` | Same row becomes REGISTERED |
| Account verifies a phone held by a guest | Ask; on consent move everything in one transaction, then delete the guest row |
| Phone typed at registration without proof | Stored as unverified; no link |
| Same email only | No link |
| Phone on another REGISTERED account | Refuse |

The merge runs in one IAM transaction on the shared `memora_v3` database. It is the single approved exception to schema ownership and lives in one repository file.

1. Lock both user rows in id order; check their state again.
2. Move `design.ring_designs.customer_id`, `ordering.orders.customer_id`, `personalization.engraving_sources.customer_id`, `ordering.payments.created_by_user_id`, `platform.notifications.user_id` (drop guest rows whose `event_key` the account already has), `platform.chat_messages.user_id`, `platform.assets.uploaded_by_user_id`, `platform.audit_events.actor_user_id`.
3. Delete the guest row. A foreign key that still points to it fails the delete and rolls everything back.
4. Set the phone and `phone_verified_at` on the account.
5. After commit, record the audit event with counts only.

A guest access token is valid only while its row is still GUEST and ACTIVE, so an upgraded or merged guest loses it at once.

### 3.5. Admin

- User item: `{ id, fullName, accountType, status, email?, emailVerifiedAt?, phoneMasked?, phoneVerifiedAt?, hasPassword, googleLinked, roleCodes, lastLoginAt?, createdAt, updatedAt }`.
- `GET /admin/users` query: `page, limit, status, q, accountType=GUEST|REGISTERED, isStaff=true|false, roleCode`. `q` matches email, name or phone. `isStaff` means "has a role other than CUSTOMER". `FORMER_STAFF` is gone: V3 keeps no revoked rows. A leaver becomes INACTIVE and keeps the role.
- `status` is `ACTIVE | INACTIVE | LOCKED` everywhere. `DISABLED` is gone. INACTIVE and LOCKED revoke every session. `STATUS_CHANGED:<status>` stays.
- `authorization`: `{ userId, status, accountType, roleCodes, roles: [{ code, name }], permissionCodes }`.
- `POST …/roles` returns `201` `{ userId, roleCode }`; a GUEST row is `409 GUEST_CANNOT_HAVE_ROLE`. `DELETE …/roles/:roleCode` has no body, returns `200` `{ userId, roleCode }`, and `404` when the user lacks the role. Keep `LAST_ACTIVE_ADMIN`, `CUSTOMER_ROLE_NOT_MANUAL` and `CANNOT_REVOKE_OWN_ROLE`.
- Role item `{ code, name, description? }`; permission item `{ code, description? }`.
- `POST /admin/users` and `POST …/password/reset` take an optional `password` (same rule as registration). Sent: it is used and not returned. Omitted: IAM generates one and returns it once (`initialPassword`, `temporaryPassword`). Both answers are `Cache-Control: no-store`.
- `PATCH /admin/users/:userId` body `{ fullName?, email? }`, at least one, returns the user item. Staff accounts only. A new email counts as verified, kills the open password-reset link and ends every session. The phone is not editable here: it needs a phone proof.
- Status, password reset and `PATCH` never apply to the caller's own account (`403 CANNOT_MANAGE_OWN_ACCOUNT`), and only an ADMIN may use them on an ADMIN (`403 ADMIN_ROLE_REQUIRED`). Reset and `PATCH` need a staff account (`409 STAFF_ACCOUNT_REQUIRED`).

### 3.6. Sessions

- The access token carries `sid`, the id of its refresh session. `ValidateAccessToken` refuses it once that session is gone, so logout, logout-all, password change or reset, `INACTIVE`, `LOCKED` and an email change take effect on the next request, not after 15 minutes.
- A token without `sid` (issued before this change) is refused: users sign in once more after the release.
- Every authenticated request now reads Redis. When Redis fails the answer is `503` (`504` when it hangs), never "allowed".
- The per-user session list in Redis is extended at each refresh, so logout-all also reaches sessions older than the idle limit.

## 4. Data

- `schema.prisma` describes the 5 V3 tables only, schema `iam`. Partial indexes and checks stay in SQL.
- V3 migrations go in a new folder `apps/iam-service/prisma/migrations-v3`, used by `prisma.config.ts`. The old folder is not edited. The first statement stops with a clear error when `iam.customer_identities` exists, so it can never run on the old database. The DDL equals the `iam` part of `MEMORA_V3_SCHEMA.sql`; a database built from that file is marked with `migrate resolve --applied`.
- `20261228100000_iam_v3_guest_email` lets a guest be known by a verified phone or a verified email (claims made at the store). It is safe on a database that already has the new rule.
- Seed: 6 roles and 24 permissions, upserted by code. Grants are inserted only for a permission this run created, so a grant an Admin removed never comes back. No default ADMIN account.
- Emails are looked up lower-case and only among verified emails.

## 5. Permissions

`PERMISSIONS` holds the 23 codes of the IAM document plus `audit.read` (ADMIN). Routes of other domains still use the 55 old names, so one temporary file maps each old name to its V3 code (audit section 5.2). It is removed domain by domain in steps 3 to 8.

- Customer-only `*_OWN` names map to a code only CUSTOMER holds.
- `MEMORY_TEMPLATE_MANAGE` maps to `setting.manage` (ADMIN only; still open in the V3 documents). `DATA_RIGHTS_PROCESS` is gone with its routes ([platform-v3-shared.md](platform-v3-shared.md)).
- A test proves that no old name becomes available to a role that did not have it, except for the grants the V3 document adds on purpose, listed in the test.

## 6. Transition

Other services still read `customerIdentityId`. Until their own step, IAM fills that field with `users.id` (for a customer account and for a verified guest). The Gateway principal keeps the property name. `guestOrderSyncPending`, its decorator and its interceptor are removed.

Web, portal and mobile need changes before this branch can be used with them: new register and confirm bodies, Firebase phone proof, `INACTIVE`, `isStaff`, `DELETE` role, the three renamed routes in section 2, removed `/identities/me*` routes.

## 7. Verification

- Unit tests for every rule in sections 3 and 5.
- Integration against a throwaway PostgreSQL loaded from `MEMORA_V3_SCHEMA.sql` and a throwaway Redis: upgrade keeps the id, merge moves every table, a forced failure rolls back, concurrent confirm, concurrent guest creation for one phone, lock takes effect at once.
- `npm run verify`.
- Not covered here: real Firebase SMS and live Google sign-in.
