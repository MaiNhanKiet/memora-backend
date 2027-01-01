# Platform V3: files, settings, audit and notifications on `memora_v3`

- Branch: `refactor/platform-v3-shared` (from `refactor/iam-v3-auth` 35ca3326)
- Domain: `platform` (Experience service, contracts, Gateway; small changes in IAM, Commerce and Operations)
- Sources: `MEMORA_V3_PLATFORM_FINAL.md`, `MEMORA_V3_SCHEMA.sql`, `docs/V3_API_AUDIT.md` sections 4.2, 4.4 and 4.6
- Status: APPROVED 2026-12-27 (API list and the three answers in section 2). Built and checked on a local machine the same day (section 7); not released.

V3 is a new database. Nothing is migrated from the old `memora` database, and nothing in this plan may run against it.

## 1. Scope

In: `platform.assets`, `platform.settings`, `platform.audit_events`, `platform.notifications`; their RPCs, the Gateway routes, and what the other services need to keep compiling and to send notices and audit events in the V3 shape.

Out: `platform.chat_messages` and `platform.knowledge_documents` (12 chatbot and knowledge APIs), the `memory` schema, and the upload routes of each domain. They keep their old code and models and do not work on `memora_v3` until their own step.

## 2. API list (14)

All paths are under `/api/v1`. `U` = any signed-in user, own data only.

| # | API | Auth | Change |
|---|---|---|---|
| 1 | `GET /admin/audit-logs` | `audit.read` | Edit (V3 fields, `field` filter) |
| 2 | `GET /admin/settings` | `setting.manage` OR `delivery.manage` | Renamed from `/admin/system-configurations` |
| 3 | `PUT /admin/settings/:key` | `setting.manage` | Renamed, V3 keys |
| 4 | `GET /notifications` | U | Keep |
| 5 | `GET /notifications/unread-count` | U | Keep |
| 6 | `GET /notifications/stream` | U | Keep (SSE) |
| 7 | `PATCH /notifications/read-all` | U | Keep |
| 8 | `GET /notifications/:notificationId` | U | Keep |
| 9 | `PATCH /notifications/:notificationId/read` | U | Keep |
| 10 | `PATCH /notifications/:notificationId/unread` | U | Keep |
| 11 | `POST /assets/uploads` | U, plus a permission per file type | New |
| 12 | `GET /assets/:assetId/url` | U | New |
| 13 | `POST /admin/notifications/test` | `setting.manage` | New (approved after the first 12, same day) |
| 14 | `GET /store` | public | New on 30/12/2026: name, address, phone, opening hours and the coming days it is closed |

Removed routes: `GET /admin/system-configurations/:key/history` (use API 1), `POST /notifications/read-all`, `DELETE /notifications/:notificationId`, `POST /notifications/devices`, `DELETE /notifications/devices/:installationId`, `POST /shares`, `GET /shares/:shareToken`, `DELETE /shares/:shareLinkId`, `POST /data-rights/requests`, the three `/admin/data-rights/requests*` routes. Without share links the two design routes that create and revoke them cannot work either, so `POST /design/drafts/:draftId/share-links` and its `DELETE` go in this step (already "Bỏ" in the API audit).

Answers of 2026-12-27: a customer marks notifications read and never deletes them; no push to phones for now, in-app and email stay; a customer who wants the account removed contacts the store and an Admin sets it `INACTIVE`.

## 3. Request and response contract

### 3.1. Settings

- Item: `{ key, value, default, description, updatedAt?, updatedByUserId? }`. The list always has the 21 keys. A key that was never saved shows its default and no `updatedAt`.
- `PUT` body `{ value, expectedUpdatedAt? }`, returns the item. `value` is a number, a string, an object or an array, depending on the key.
  - `404 SETTING_NOT_FOUND`: unknown key. `400 SETTING_INVALID_VALUE`: the value breaks the rule of its key.
  - `409 SETTING_CHANGED`: `expectedUpdatedAt` was sent and is not the stored one. Send `null` for a key that was never saved.
  - The same value again returns `200` and writes nothing.
- The change and its audit event are one transaction. A change applies to new transactions only (PLA-06); services pick it up within 60 seconds.

| Key | Default | Rule |
|---|---|---|
| `deposit_percent` | 50 | integer 1 to 100 |
| `deposit_payment_minutes` | 15 | integer 5 to 1440 |
| `quote_valid_days` | 3 | integer 1 to 90 |
| `quote_request_daily_limit` | 5 | integer 1 to 100. Added on 27/12/2026; the Design step enforces it |
| `ai_generation_daily_limit` | 5 | integer 0 to 100 |
| `custom_estimate` | `{ai_min_weight_g: 3, ai_min_labor_vnd: 500000}` | weight above 0 to 100, labor integer from 0 |
| `delivery_fee_bands` | 10 km 0đ, 20 km 50.000đ, 30 km 70.000đ | 1 to 10 bands, `max_km` rising, `fee_vnd` integer from 0 |
| `delivery_cutoff_time` | `16:00` | `HH:mm` |
| `delivery_booking_days` | 30 | integer 1 to 365 |
| `delivery_hold_minutes` | 15 | integer 5 to 1440 |
| `delivery_max_customer_failures` | 2 | integer 1 to 10 |
| `delivery_code_max_attempts` | 5 | integer 1 to 20 |
| `memory_pin_max_attempts` | 5 | integer 1 to 20 |
| `warranty_months` | 12 | integer 0 to 120 |
| `service_warranty_days` | 30 | integer 0 to 3650 |
| `ai_generation_design_limit` | 3 | integer 0 to 20 |
| `delivery_same_day_cutoff_time` | `10:00` | `HH:mm` |
| `direct_return_days` | 7 | integer 0 to 365 |
| `claim_sla_days` | `{decision: 2, inspection: 3}` | working days, integers 1 to 60 |
| `claim_pickup_qr_days` | 7 | integer 1 to 30 |
| `quote_response_days` | 2 | working days, integer 1 to 30 |
| `preset_completion_days` | `{plain: 3, engraved: 5}` | working days, integers 1 to 60 |
| `auto_assign_work` | `true` | true or false |
| `unclaimed_order_days` | 60 | integer 31 to 365 |
| `store_holidays` | `[]` | at most 366 different real dates `YYYY-MM-DD`, saved in order |
| `store_contact` | `{name, address, phone: null}` | name 1 to 100, address 1 to 300 characters, phone 10 digits from 0, or null |

The last 6 keys were added on 28/12/2026 with the new main flows. Design, Delivery and After-sales enforce them in their own steps. `store_contact` was added on 30/12/2026.

`GET /store` (decided 30/12/2026) is what a customer needs to come: `{ name, address, phone, hours: { weekdays, opensAt, closesAt }, holidays }`. The hours are Monday to Saturday, 9:00 to 21:00, in code (`store.rules.ts`), because the deadlines of claims and repairs count with them. The store is closed on public holidays: an Admin enters the dates in `store_holidays`, the days of Tết once the calendar of the year is announced. Only the dates from today on are returned. Delivery keeps its own days.

The 13 old keys are gone. Operations keeps the ones V3 has no key for as constants until the Delivery step.

### 3.2. Audit

- Item: `{ id, actorUserId?, action, entityType, entityId?, changes?, ipAddress?, createdAt }`. No `actorUserId` means the system did it. `changes` is `{ "field": [before, after] }` plus plain facts.
- Query: `actorUserId, entityType, entityId, action, field, fromDate, toDate, page, limit`. `field` keeps the events whose `changes` has that name. The history of one setting is `?entityType=settings&field=deposit_percent`: a setting has no UUID, so its key is the field name.
- `entityType` is a table name (`users`, `roles`, `settings`), `action` is upper case (`ROLE_ASSIGNED`).
- Only important actions are recorded. The Gateway no longer records every write request. Today's writers are IAM (login, registration, password, phone, Google link, guest merge, status, roles, permissions) and settings. Each later step adds its own actions.
- Append only: no update, delete or automatic clean-up. How long to keep the rows is still open.

### 3.3. Notifications

- Item: `{ notificationId, notificationType, title, body, actionPath?, readAt?, createdAt }`. `referenceType` and `referenceId` are gone: V3 has no such columns, `actionPath` says where to go.
- One event makes one notification per person (`UNIQUE (user_id, event_key)`), also when it is sent twice.
- Every recipient is a `users` row. A notice goes to one user or to every active user of a role. The single Manager mailbox (`MANAGER_ALERT_EMAIL`) is gone: Manager alerts go to every active MANAGER, in the app and by email.
- Titles, texts, links and "does this type send an email" live in one catalog file in Experience (`notification-catalog.ts`). The layout of the email lives in Resend. There is no API or screen to edit either: the texts depend on variables and links of the code.
- 44 types of V3, 16 also by email (updated 2026-12-28): 15 for customers and `REFUND_NEEDS_REVIEW` for the Manager. An email goes out only when the customer has to act, money moves, or the customer has to be there. `ORDER_CANCELLED` is an email only with `paidAmount`, so an unpaid order is only in the app.
  - 26 more types belong to the old flows, whose code still sends them. Each is removed by the step that replaces its flow.
  - 16 of the 44 names already existed. Their old callers keep working with the variables they send today; `amount`, `remainingAmount`, `paidAmount`, `deliverySession`, `feeAmount` and `claimNo` are optional for them until their step. `DELIVERY_DEPARTED`, `DELIVERY_ETA_NEAR`, `DELIVERY_FAILED` and an unpaid `ORDER_CANCELLED` are no longer emails, for the old callers too.
  - Each of the 16 email types has two facts (label and value) that the email shows large, for example "Giá báo" and "Giữ giá đến". They are stored in `platform.notifications.email_facts` (migration `20261228150000_platform_v3_email_facts`); a row without them gets the default values of the template.
  - A notice can bring one file (`attachmentAssetId` of `EnqueueNotification`, `assets.id`). It is kept in the same column, as `{ facts?, attachmentAssetId }`, and read from the storage when the email is sent. A file that cannot be read counts as a failed try. The app shows no file: the page of the order has it.
- `POST /admin/notifications/test` body `{ notificationType }`, `201` with the notification plus `emailStatus` and `emailReason?`. It goes only to the caller, with made-up values, a title that starts with `[Thử]` and a link to the home page. The email is sent before the answer instead of through the job, so the Admin sees at once why it failed: `APP_ONLY_TYPE`, `EMAIL_NOT_CONFIGURED`, `NO_VERIFIED_EMAIL`, `IAM_UNAVAILABLE` or the error code of Resend (`RESEND_not_found`: no such template).
- Email: the row is inserted with `email_status = PENDING`; a background job sends it.
  - The table is the queue. A worker locks the row with `FOR UPDATE SKIP LOCKED` while it sends, so two workers never send the same email. The notification id is the Resend idempotency key, for a crash between sending and saving.
  - The address is the verified email of an ACTIVE account, read from IAM at send time. No such address: `NONE`.
  - A failure is retried after 1, 5, 15, 60 and 240 minutes, then `FAILED`. Anything still pending after 24 hours is `FAILED` too, so an outage never ends in a flood of old mail.
  - Resend templates, all published: `memora-notification` (`TITLE`, `BODY`, `LINK_URL`, and `MAIN_LABEL`, `MAIN_VALUE`, `SIDE_LABEL`, `SIDE_VALUE` with default values), `memora-otp` (`OTP`, `TITLE`, `BODY`), `password-reset` (`RESET_LINK`). There is no `memora-receipt`.
  - IAM sends no plain-text email any more: every code uses `RESEND_TEMPLATE_VERIFY`, the Google link and unlink notice uses `RESEND_TEMPLATE_NOTIFICATION` (optional, default `memora-notification`).
- SSE events: `notification.created`, `.read`, `.unread`, `.read_all`. `notification.deleted` is gone.

### 3.4. Files

- `POST /assets/uploads` body `{ assetType, fileName, mimeType, sizeBytes, isPrivate? }`, `201` `{ assetId, uploadUrl, method: "PUT", headers, expiresAt }`. The client sends the file to `uploadUrl` with exactly those headers. The link lives 15 minutes and accepts only that type and size.

| `assetType` | Permission | Types | Limit |
|---|---|---|---|
| `IMAGE` | none | jpg, png, webp | 10 MB |
| `MODEL_3D` | `catalog.manage` | glb | 25 MB |
| `AUDIO` | `source.manage` | mp3, m4a, wav, webm, ogg | 10 MB |
| `DOCUMENT` | `knowledge.manage` | pdf, docx, txt, md | 20 MB |

- `FINGERPRINT` comes only from the store device (PER-03) and `ARTWORK` only from the system, so both are `400` here.
- `isPersonal` (gRPC only) is for a `DOCUMENT` the system makes for one customer: it goes to `private/documents/<year>/<id>.pdf`.
- `isPrivate` defaults to `true`. `false` is allowed for `IMAGE` and `MODEL_3D` with `catalog.manage`.
- `GET /assets/:assetId/url` returns `{ url, expiresAt, fileName, mimeType, sizeBytes }`, valid 10 minutes, for a public file or for the person who uploaded it. Everyone else gets `404 ASSET_NOT_FOUND`, and so does any request for a fingerprint. Other people reach a private file through the API of its order, claim or memory, which checks its own rule and asks Experience for the link.
- `409 ASSET_NOT_UPLOADED`: the row exists, the file does not. `503 ASSET_STORAGE_UNAVAILABLE`: storage is not configured or does not answer; this code reaches the client, unlike other 5xx.
- Still open: removing files that were uploaded and never used. It needs every table that points to `assets`, so it waits for the last domain.

## 4. Data

- `schema.prisma` gets the four V3 models. The old models of chat, knowledge and memory stay until their step; the old platform models go.
- New folder `apps/experience-service/prisma/migrations-v3`, used by `prisma.config.ts`. The old folder is not edited. The first statement stops when `platform.system_configurations` exists, so it can never run on the old database. The DDL equals the four tables of `MEMORA_V3_SCHEMA.sql`; a database built from that file is marked with `migrate resolve --applied`. IAM migrates first (foreign keys to `iam.users`).
- Experience refuses to be ready on a database that is not V3, whatever its name.
- No seed: a missing setting falls back to its default in code.

## 5. Service contracts

- `PlatformSettingsService`: `GetSettings(keys)`, `UpdateSetting`. `PlatformAuditService`: `ListAuditLogs`. `PlatformAssetService`: `CreateAssetUpload`, `GetAssetUrl`. All in `proto/experience/v1/platform.proto`.
- `PlatformNotificationService.EnqueueNotification { eventKey, notificationType, userId | roleCode, variables }`. The two shipper announcements and the push, delete and share RPCs are gone.
- IAM adds `ListActiveUserIdsByRole` (internal). Experience needs `IAM_GRPC_URL` for role notices and for email.
- Audit events of other services keep going through the `platform-audit` queue, in the V3 shape. The client IP travels in gRPC metadata (`x-client-ip`) next to the request id. Until this step neither reached the handlers of any service, because the logging interceptor opened the context too late (`libs/observability/src/interceptors/logging.interceptor.ts`).
- `PlatformNotificationService.SendTestNotification` serves API 13.
- Removed with the data-rights routes: the export RPCs of IAM and Commerce and the Memory part. The Operations erasure code is tied to artwork retention and goes with the Personalization step.
- A Memory invitation no longer sends an email (the invited person has no account); the owner shares the link that the API already returns.

Open for the Selling step: a guest has only a phone number, so no notice reaches them (no sign-in, no email). Proposal: an optional email at checkout.

Also open for the Selling step: V3 has no outbox table in Commerce or Operations. The platform document wants the notification written in the same transaction as the business change, which means those services insert into `platform.notifications` and `platform.audit_events` themselves. The email job already works for rows written by anyone.

## 6. Before this can be used

- **Web, portal, mobile:** new settings routes and values, no design share links and no new design codes, no push registration, no delete of a notification. `referenceType` and `referenceId` are gone, so the portal inbox (`components/shared/notification-inbox.tsx`) has to open `actionPath`. The links `/work-orders/<id>` and `/shipper/trips/<id>` were chosen here and must exist in the portal.
- **Resend:** publish the three templates of section 3.3 and set `RESEND_TEMPLATE_VERIFY=memora-otp`. The old verification template has no `TITLE` and `BODY`.
- **Server deploy:** `deploy/scripts/lib.sh` (`assert_domain_database_url`) and `deploy/host/memora-deploy.sh` (`verify_domain_grants`, backup) still accept only the database `memora`, and the deploy migrates only IAM. They refuse Experience on `memora_v3`. They change when the last domain is on V3; do not deploy a V3 branch before that.
- **Database order:** IAM migrates first, then Experience.

## 7. Verification

- Unit tests for the rules in section 3.
- Live run on a throwaway PostgreSQL loaded from `MEMORA_V3_SCHEMA.sql`, a throwaway Redis, a local S3 server and a mail stub: every API, both roles of failure (401, 403, 404, 409, 503), two email workers at once, retry and give-up, SSE, upload and download.
- `npm run verify`.
- Not covered here: real Resend templates, real Garage storage.

Results of 2026-12-27 on a local machine:

| Check | Result |
|---|---|
| Typecheck, eslint, boundaries, guardrails, `proto:check`, `check-deploy`, `docs:api-by-role --check` | PASS |
| Build of the five apps, Gateway boot | PASS |
| Jest | 1,341 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts` books the fixed date 2026-12-17, which is now in the past; it failed before this step too |
| `migrate deploy` of IAM then Experience on an empty database, run twice; refused on the old database | PASS |
| Live: APIs 1 to 12, SSE, upload and download | 115/115 |
| Live: API 13 with all 42 types, Resend refusing, no Resend, IAM down | 22/22 |
| Live: email sender (two workers, retry, 24 hours, worker killed while sending), no storage, Experience down | PASS |
| Live: sign-in and admin APIs of step 1 again | PASS |

Notification list of 2026-12-28, same machine: typecheck, lint, proto, boundaries, guardrails and Gateway boot PASS; Jest 1,487 passed, 5 skipped, 1 failed (`pickup-holiday.spec.ts`, same reason as above). Live test API with all 70 types against the mail stub: 16 of the 44 V3 types sent an email with two facts, 28 were only in the app. Not run: real Resend templates and a real mailbox; the Google notice and the three codes were checked only as payloads.

Found by the live run and fixed: request id and client IP were lost in every service (section 5); `ASSET_STORAGE_UNAVAILABLE` was hidden by three error layers. Not changed: `AR_SCAN_UNAVAILABLE` of the Memory AR scan is thrown as an HTTP 503 in Experience, so the same filter hides it; it goes with the Memory step.
