# Thông báo người dùng: hộp thư trong app, SSE (web), FCM (mobile), tích hợp email hiện có

## 1. Thông tin

- Nguồn yêu cầu: `Downloads\fix\memora-notification-backend-plan.md` (kiến trúc Notification Service → PostgreSQL + Outbox → Redis Pub/Sub → SSE / BullMQ → FCM).
- Domain / service: `platform` / Experience (sở hữu `platform.notifications`); Gateway (REST + SSE); Operations, Experience (nguồn sự kiện); contracts.
- Trạng thái: APPROVED (quyết định ở mục 9). Bắt đầu sau khi plan audit log/cấu hình merge (Gateway Redis, `system_configurations`).
- Không tạo microservice mới; Notification Service = module `platform/notifications` đã có trong Experience.

## 2. Audit repo (10/12/2026)

| Thành phần | Hiện trạng | Vị trí |
|---|---|---|
| Bảng thông báo | **Đã có** `platform.notifications`: người nhận (`recipient_user_id`, `recipient_customer_identity_id`, `recipient_email`), `notification_type`, `title`, `body`, `channel` (mặc định `IN_APP`), `reference_type/id`, `status` (PENDING…), `scheduled_at`, `sent_at`, `read_at`, `failure_reason`, `dedupe_key` (unique), `attempt_count`. Index sweep cho PENDING. **Production: 0 dòng.** | `apps/experience-service/prisma/schema.prisma` |
| Tạo thông báo | **Đã có** RPC `EnqueueNotification` (dedupe_key chống trùng, template variables, hẹn giờ ≤ 400 ngày). Mỗi dòng hiện là **một lần gửi email**. | `proto/experience/v1/notification.proto`, `platform/notifications/application/enqueue-notification.use-case.ts` |
| Gửi email | **Đã có** BullMQ trên queue Redis + worker (`NOTIFICATION_MAX_ATTEMPTS = 5`, concurrency 5), sweeper 5 phút quét PENDING bị kẹt, adapter Resend. | `platform/notifications/infrastructure/` |
| Loại thông báo | **Đã có** 23 mã: QC/hoá đơn, giao hàng (DELIVERY_*), đơn không đến nhận (UNCLAIMED_*), hậu mãi (CLAIM_*), `MEMORY_INVITATION`, `DATA_EXPORT_READY`, và các mã nhắc Manager. | `libs/contracts/src/experience/notification.grpc.ts`, `domain/notification-templates.ts` |
| Nguồn sự kiện | Operations (giao hàng/pickup qua `process-pickup-notification.use-case.ts`, SLA hậu mãi), Experience (lời mời Memory, xuất dữ liệu). **Commerce chưa phát thông báo nào** (thanh toán, đơn). IAM gửi OTP thẳng qua Resend, không qua module này. | |
| In-app hiện có | **Một phần**: `GET /notifications`, `POST /notifications/read-all`, `PATCH /notifications/:id/read` nhưng **chỉ cho shipper** (`DELIVERY_ACCEPT`), dùng cho thông báo chuyến giao (`AnnounceDeliveryTrip`). Chưa có unread count, cursor, unread, delete, chi tiết. | `apps/api-gateway/src/modules/platform/notifications/` |
| SSE | **Đã có tiền lệ**: `GET /orders/:orderId/payments/stream` dùng `@Sse`, heartbeat 25 giây, Subject trong bộ nhớ Gateway; `ResponseTransformInterceptor` đã bỏ qua route SSE. | `apps/api-gateway/src/modules/ordering/payments/` |
| Xác thực | Access token Bearer, Gateway gọi IAM `ValidateAccessToken` mỗi request (thu hồi phiên có hiệu lực ngay). Refresh token ở cookie httpOnly + CSRF. **Không** có cookie access token. | `apps/api-gateway/src/modules/iam/auth/guards/jwt-auth.guard.ts` |
| Redis | 2 instance: queue Redis (`appendonly`, `noeviction`) cho BullMQ; cache Redis riêng. **Gateway chưa kết nối Redis** (plan audit log đang thêm `QUEUE_REDIS_*` cho Gateway). | `deploy/infra/compose.yaml`, `libs/config/src/env/queue-redis.env.ts` |
| Outbox | Chưa có outbox cho thông báo. Có outbox thiết bị USB/MQTT ở Operations (khác mục đích). | |
| FCM / thiết bị push | **Chưa có** gì: không Firebase Admin SDK, không bảng thiết bị, không credentials. | |
| Device/MQTT | Operations nhận dữ liệu máy quét vân tay qua MQTT; **chưa có** sự kiện thiết bị nào được định nghĩa là thông báo cho người dùng → không tự thêm. | |
| Hạ tầng trước Gateway | Cloudflare Tunnel (`memora-cloudflared`): SSE đi qua được, cần heartbeat < 100 giây; không có nginx buffering. | |

## 3. Kiến trúc đề xuất (theo repo)

```
Operations / Experience / Commerce ──gRPC EnqueueNotification──▶ Experience platform/notifications
                                                                   │ 1 transaction
                                                                   ▼
                                        platform.notifications (hộp thư) + notification_deliveries
                                        (EMAIL, PUSH) + notification_outbox
                                                                   │ Outbox dispatcher (claim/lease)
                              ┌────────────────────────────────────┼──────────────────────────┐
                              ▼                                    ▼                          ▼
                     Redis Pub/Sub (queue Redis)          BullMQ email (đã có)        BullMQ push (mới)
                     kênh memora:notifications                     │                          │
                              ▼                               Resend                    FCM worker → Firebase
                     Gateway SSE /notifications/stream
                              ▼
                         Web (fetch-based SSE)            REST /notifications/* ← Web + Mobile đồng bộ
```

- PostgreSQL (Experience) là nguồn sự thật. SSE và push chỉ là tín hiệu; FE luôn đồng bộ lại qua REST.
- Tách "hộp thư" khỏi "kênh gửi": một sự kiện tạo **một** dòng thông báo cho người nhận, cộng các dòng `notification_deliveries` cho từng kênh (EMAIL, PUSH theo thiết bị). Email hiện tại chuyển sang mô hình này, hành vi gửi giữ nguyên.

## 4. Dữ liệu (Experience, schema `platform`)

**`notifications`** (sửa bảng có sẵn, production 0 dòng nên đổi an toàn):
- Thêm: `event_id` (khoá chống trùng của sự kiện, thay vai trò `dedupe_key` — giữ cột cũ làm alias), `data_json` (dữ liệu điều hướng tối thiểu: `notificationId`, `type`, `referenceType`, `referenceId`, đường dẫn trong app), `deleted_at`, `inbox_visible` (thông báo chỉ-email như OTP/khách vãng lai không hiện trong hộp thư).
- Index: `(recipient_user_id, created_at DESC) WHERE deleted_at IS NULL`, unread `(recipient_user_id) WHERE read_at IS NULL AND deleted_at IS NULL`.
- `channel`, `status`, `attempt_count`, `failure_reason` chuyển sang `notification_deliveries` (giữ cột cũ một bản để migration an toàn, ngừng ghi).

**`notification_deliveries`** (mới): `id`, `notification_id`, `channel` (`EMAIL` | `PUSH`), `push_device_id` (PUSH), `status` (`PENDING` | `SENT` | `FAILED` | `SKIPPED`), `attempt_count`, `last_error`, `provider_message_id`, `scheduled_at`, `sent_at`. Unique `(notification_id, channel, push_device_id)`.

**`push_devices`** (mới): `id`, `user_id`, `installation_id`, `fcm_token`, `platform` (`IOS` | `ANDROID`), `app_version`, `active`, `last_seen_at`, `created_at`, `updated_at`. Unique `(installation_id)` (một máy một dòng, đổi tài khoản thì chuyển chủ), unique `(fcm_token)`. Phase 3 thêm `customer_identity_id` (customer identity đã xác thực của user lúc đăng ký máy) để thông báo gửi theo customer identity tìm được thiết bị mà không cần gọi IAM, giống cách hộp thư khớp actor.

**`notification_outbox`** (mới): `id`, `notification_id`, `kind` (`PUBLISH_CREATED` | `PUBLISH_STATE` | `ENQUEUE_EMAIL` | `ENQUEUE_PUSH`), `payload_json`, `status` (`PENDING` | `DONE` | `FAILED`), `attempts`, `available_at`, `locked_by`, `locked_until`, `created_at`. Index `(status, available_at)`. Phase 4 thêm `last_error`, `processed_at` (dọn bản `DONE` sau 7 ngày).

## 5. API (Gateway, prefix `/api/v1`)

| Route | Quyền | Ghi chú |
|---|---|---|
| `GET /notifications?cursor=&limit=&status=unread\|read` | mọi user đã đăng nhập (chỉ của mình) | Cursor theo `(created_at, id)`. Thay route shipper hiện có (giữ shape mục cho shipper). |
| `GET /notifications/unread-count` | như trên | |
| `GET /notifications/stream` | như trên | SSE, mục 6 |
| `GET /notifications/:id` | chủ thông báo | Người khác: 404 |
| `PATCH /notifications/:id/read`, `PATCH /notifications/:id/unread` | chủ | Idempotent |
| `PATCH /notifications/read-all` | chủ | Thay `POST /notifications/read-all` hiện có (giữ alias một bản cho shipper app) |
| `DELETE /notifications/:id` | chủ | Xoá mềm |
| `POST /notifications/devices` `{ installationId, fcmToken, platform, appVersion? }` | user đã đăng nhập | Upsert theo `installationId`; token đổi thì cập nhật; máy đang thuộc user khác thì chuyển chủ |
| `DELETE /notifications/devices/:installationId` | chủ thiết bị | Gọi khi logout/chuyển tài khoản |

Không có API cho user tự tạo thông báo. Tạo thông báo chỉ qua RPC nội bộ `EnqueueNotification` (đã xác thực internal caller).

## 6. SSE

- Gateway subscribe kênh Redis Pub/Sub `memora:notifications:v1` bằng **một connection riêng** mỗi instance; giữ map `userId → các kết nối`, chỉ đẩy sự kiện đúng `userId` đã xác thực.
- Sự kiện: `notification.created` (kèm `notificationId`, `type`, `title`, `createdAt`), `notification.read`, `notification.unread`, `notification.read_all`, `notification.deleted`, `unread_count` (gửi ngay khi mở stream), `resync` (FE gọi lại REST), `heartbeat` mỗi 25 giây.
- Xác thực: **Bearer header qua fetch-based SSE** (như stream thanh toán hiện có); không đưa token vào URL. Gateway xác thực lại token với IAM định kỳ (mỗi 5 phút) và đóng stream khi token hết hạn hoặc phiên bị thu hồi; FE refresh token rồi mở lại.
- Redis mất kết nối: Gateway tự kết nối lại, khi nối lại gửi `resync` cho mọi stream đang mở.
- Giới hạn: tối đa 5 stream mỗi user (tab/máy), vượt thì đóng stream cũ nhất.
- Graceful shutdown: đóng stream có `retry` để FE nối lại sang instance khác.

## 7. FCM (mobile)

- Firebase Admin SDK trong Experience (worker), credentials service account qua secret file (`/opt/memora/secrets`), không đưa vào image.
- Queue BullMQ `platform-push`; job id ổn định = `delivery id`; mỗi thiết bị một job, retry độc lập (5 lần, backoff).
- Lỗi token (`registration-token-not-registered`, `invalid-argument` về token) → `push_devices.active = false`, delivery `SKIPPED`; lỗi tạm thời (`unavailable`, `internal`, quota) → retry.
- Payload: `notification { title, body }` + `data { notificationId, type, referenceType, referenceId }`; không dữ liệu nhạy cảm. FCM nhận ≠ thiết bị đã nhận.
- Logout/chuyển tài khoản: app gọi `DELETE /notifications/devices/:installationId`; đăng nhập lại gọi `POST` để gắn chủ mới.

## 8. Transactional outbox

- `EnqueueNotification`: một transaction ghi `notifications` + `notification_deliveries` + `notification_outbox`. Trùng `event_id` → trả bản cũ, không ghi gì thêm.
- Đọc/đánh dấu/xoá: cập nhật `notifications` + outbox `PUBLISH_STATE` cùng transaction.
- Dispatcher (Experience, chạy liên tục): claim theo lô bằng `FOR UPDATE SKIP LOCKED` + `locked_until` (lease 30 giây), xử lý từng bản ghi độc lập: publish Redis / enqueue BullMQ (job id ổn định nên enqueue lặp không tạo job trùng). Lỗi → `attempts + 1`, `available_at` giãn dần; quá 10 lần → `FAILED`, log cảnh báo; có lệnh xử lý lại backlog.
- Sweeper email hiện có chuyển sang quét `notification_deliveries`.
- Dọn outbox `DONE` cũ hơn 7 ngày.

## 9. Quyết định đã chốt (10/12/2026)

| # | Quyết định |
|---|---|
| N1 | Hộp thư (REST + SSE) cho khách có tài khoản và mọi staff (Customer, Manager, Store Staff, thợ, shipper, Admin). Khách vãng lai chỉ nhận email. |
| N2 | Push (FCM) cho mọi loại có trong hộp thư. Email giữ như hiện tại. |
| N3 | Thông báo cho Manager (`*_MANAGER_REVIEW`, `*_MANAGER_SUMMARY`, `CLAIM_SLA_OVERDUE`…) giữ email cấu hình, **không** đẩy vào hộp thư của user role MANAGER. |
| N4 | Thêm sự kiện mới (phase 5): thanh toán (thành công / thất bại / hết hạn: P1, P3, dịch vụ); đơn và hoàn tiền (đơn bị huỷ, yêu cầu huỷ được duyệt / từ chối, hoàn tiền đã chi); thiết kế và báo giá (thiết kế được duyệt / Manager yêu cầu sửa, báo giá cuối cần xác nhận); sản xuất (đơn vào sản xuất, giao việc cho thợ, QC không đạt cần làm lại — cho staff liên quan). Sự kiện mới vào hộp thư + push; **không thêm email** cho sự kiện mới trừ khi user yêu cầu sau. Mỗi sự kiện phát từ đúng chuyển trạng thái đã có ở service sở hữu, không tạo nghiệp vụ mới. |
| N5 | FCM: viết đủ code (worker, devices API) ngay, cờ `PUSH_ENABLED=false`; bật khi có Firebase service account và app mobile sẵn sàng. |
| N6 | Giữ thông báo 180 ngày, khoá `NOTIFICATION_RETENTION_DAYS` trong `system_configurations` (30–730); worker xoá dần. |
| N7 | Chưa làm tuỳ chọn tắt kênh theo người dùng. |
| N8 | SSE xác thực bằng Bearer qua fetch-based SSE (giống stream thanh toán). |

Còn mở (xác định khi làm phase 5, không cần user chốt nếu map được từ code): người nhận cụ thể của từng sự kiện sản xuất (thợ được giao, Store Staff/Manager theo việc) — lấy từ dữ liệu phân công đã có; nếu không xác định được người nhận thì báo lại, không gửi cho cả role.

## 10. Phase và checklist

### Phase 1 — Database + API hộp thư
- [ ] Migration Experience: sửa `notifications`, thêm `notification_deliveries`, `push_devices`, `notification_outbox` (mục 4).
- [x] `EnqueueNotification` ghi hộp thư + deliveries (email giữ nguyên hành vi, template không đổi); thêm `inbox_visible`, `data_json`.
- [x] RPC + Gateway REST mục 5 (trừ stream, devices); quyền chỉ chủ sở hữu; thay route shipper.
- [x] Test: user isolation, cursor, unread count, read/unread/read-all/delete idempotent, trùng `event_id`.
- Chấp nhận: thông báo tạo khi FE offline vẫn đọc được qua REST; email gửi như trước.
- Rủi ro: đổi mô hình email đang chạy → test hồi quy worker/sweeper.

### Phase 2 — Redis Pub/Sub + SSE
- [x] Experience publish sau khi ghi (tạm gọi trực tiếp; phase 4 chuyển sang outbox).
- [x] Gateway: kết nối queue Redis (dùng chung `QUEUE_REDIS_*` của plan audit), subscriber riêng, `GET /notifications/stream`, heartbeat, giới hạn 5 stream, xác thực lại định kỳ, `resync` khi Redis nối lại, graceful shutdown.
- [ ] Test: nhiều tab, 2 user không thấy của nhau, đồng bộ read/delete giữa tab, Redis rớt rồi nối lại, token thu hồi đóng stream, qua Cloudflare Tunnel không bị buffer (kiểm thật trên server).

### Phase 3 — BullMQ + FCM
- [x] Firebase Admin SDK, secret, queue `platform-push`, worker, phân loại lỗi, vô hiệu token. (Chưa thử với Firebase thật.)
- [x] Devices API (mục 5), chuyển chủ khi đổi tài khoản.
- [x] Test: token hết hạn, logout, chuyển tài khoản, retry độc lập từng thiết bị, job trùng. (Unit test với Prisma giả và FCM giả.)

### Phase 4 — Outbox và độ tin cậy (bắt buộc trước production)
- [x] Outbox cùng transaction, dispatcher claim/lease, backoff, FAILED + xử lý lại, dọn bản ghi cũ.
- [ ] Test tích hợp: worker dừng rồi chạy lại không mất/không trùng; Redis lỗi; FCM lỗi; nhiều instance dispatcher. (Đã có unit test cho từng tình huống với Prisma giả và claim giả lập SKIP LOCKED; còn thiếu chạy trên PostgreSQL + Redis thật.)
- [x] Theo dõi: log có `notificationId`, số outbox tồn, số delivery FAILED.

### Phase 5 — Nguồn sự kiện mới (theo mục 9.4)
- [x] Thêm mã loại + template + chỗ phát ở service sở hữu (Commerce/Operations) qua `EnqueueNotification`, mỗi sự kiện một `event_id` ổn định.

12 mã mới, **chỉ hộp thư** (không tạo delivery EMAIL): `isEmailDelivered()` trong `domain/notification-inbox-policy.ts`, dùng ở `EnqueueNotification` khi ghi delivery. Mã chỉ-hộp-thư không cần `recipient_email` (bỏ qua nếu gửi), bắt buộc có `recipient_user_id` hoặc `recipient_customer_identity_id`, thiếu thì `INVALID_ARGUMENT` `NOTIFICATION_MISSING_RECIPIENT`. Response `status` = `SKIPPED`.

| Mã | Service | Chuyển trạng thái (file: hàm) | Người nhận | `event_id` |
|---|---|---|---|---|
| `PAYMENT_SUCCEEDED` | Commerce | `infrastructure/prisma-ordering.repository.ts`: `markPaymentTransactionSucceeded` khi `applied` (mọi đường PayOS: webhook, reconcile, worker; P1, P2, P3, phí giao lại, phí dịch vụ) | chủ đơn (`orders.owner_customer_identity_id`); phí dịch vụ: chủ claim (Operations `GetClaimExecutionContext`) | `PAYMENT_SUCCEEDED:<paymentTransactionId>` |
| `ORDER_PAYMENT_EXPIRED` | Commerce | `application/order-payment-actions.use-cases.ts`: `processDeposit` khi `settleDeposit` trả `EXPIRED` (AWAITING_P1 → EXPIRED_UNPAID do claim này ghi) | chủ đơn | `ORDER_PAYMENT_EXPIRED:<orderId>` |
| `ORDER_CANCELLED` | Commerce | `application/order-lifecycle.use-cases.ts`: `CancelOrderUseCase.execute` (khách tự huỷ), `UpdateOrderStatusUseCase.execute` (→ CANCELLED) | chủ đơn | `ORDER_CANCELLED:<orderId>` |
| `ORDER_CANCELLATION_APPROVED` | Commerce | `application/order-cancellation.use-cases.ts`: `applyDecision` / `resume` khi yêu cầu `CANCELLED` hoặc `REFUND_PENDING` (gồm `cancelUnclaimed`) | chủ đơn | `ORDER_CANCELLATION_APPROVED:<requestId>` |
| `ORDER_CANCELLATION_REJECTED` | Commerce | như trên, yêu cầu `REJECTED` | chủ đơn | `ORDER_CANCELLATION_REJECTED:<requestId>` |
| `REFUND_PAID` | Commerce | `application/refund-payout.use-cases.ts`: sau `repository.apply` (create, refresh, reconcile) khi refund `SUCCEEDED`; `application/claim-finance.use-cases.ts`: `confirm` | chủ đơn, hoặc chủ claim nếu là hoàn tiền claim | `REFUND_PAID:<refundTransactionId>` |
| `DESIGN_APPROVED` | Commerce | `application/apply-ring-item-review-transition.use-case.ts`: `execute`, version → `MANAGER_APPROVED` | chủ đơn | `DESIGN_APPROVED:<ringItemVersionId>:<submitted_at ms>` |
| `DESIGN_CHANGES_REQUESTED` | Commerce | như trên, → `CHANGES_REQUESTED` | chủ đơn | `DESIGN_CHANGES_REQUESTED:<ringItemVersionId>:<submitted_at ms>` |
| `FINAL_QUOTE_READY` | Commerce | `application/final-quote.use-cases.ts`: `PublishFinalQuoteUseCase.execute` (DRAFT → ISSUED, đơn AWAITING_FINAL_CONFIRMATION; không phát ở luồng All-NONE tự xác nhận) | chủ đơn | `FINAL_QUOTE_READY:<quoteId>` |
| `ORDER_IN_PRODUCTION` | Operations | `production/work-orders/application/work-order-execution.use-cases.ts`: `start` khi Commerce trả `IN_PRODUCTION` → outbox `fulfillment_events` | chủ đơn (`ownerIdentityId` từ Commerce `GetPickupOrderContext`) | `ORDER_IN_PRODUCTION:<orderId>` |
| `WORK_ORDER_ASSIGNED` | Operations | `production/work-orders/infrastructure/prisma-work-order.repository.ts`: `assign` (assignment mới, cùng transaction) → outbox | thợ được giao (`work_order_assignments.jeweler_user_id`) | `WORK_ORDER_ASSIGNED:<assignmentId>` |
| `QC_REWORK_REQUIRED` | Operations | `production/final-qc/infrastructure/prisma-final-qc.repository.ts`: `applyDisposition` nhánh REWORK (cùng transaction) → outbox | thợ có assignment ACTIVE của Work Order bị QC FAIL; không có thì không phát | `QC_REWORK_REQUIRED:<qcResultId>` |

Cách phát:
- Commerce không có outbox: gọi `ExperienceCustomerNotifier` sau commit, không chờ (`void`), không bao giờ throw; lỗi chỉ log `warn`, không retry (replay cùng chuyển trạng thái gửi lại cùng `event_id`). Kết nối mới `EXPERIENCE_GRPC_URL` + `EXPERIENCE_INTERNAL_GRPC_SECRET` (tuỳ chọn; thiếu thì bỏ qua sự kiện).
- Operations dùng outbox sẵn có `fulfillment.fulfillment_events` (ghi cùng transaction với phân công/REWORK; `ORDER_IN_PRODUCTION` ghi ngay sau khi Commerce trả `IN_PRODUCTION`, lỗi chỉ log), `PickupNotificationWorker` gửi và retry.
- Không phát: thanh toán thất bại (không có chuyển trạng thái: webhook mã khác `00` không ghi DB); link thanh toán P1/P2/P3 hết hạn (không có gì ghi `EXPIRED`); phí giao lại/phí dịch vụ hết hạn (chỉ đóng lười khi tạo link mới); QC FAIL chưa có quyết định, QC claim FAIL, REWORK từ ngoại lệ bàn giao; mọi thông báo cho Manager (N3).

## 11. Config / env / hạ tầng

- Gateway: `QUEUE_REDIS_*` (trùng với plan audit log — chỉ thêm một lần).
- Experience: `FIREBASE_SERVICE_ACCOUNT_FILE` (đường dẫn secret), cờ `PUSH_ENABLED` (mặc định false). Thiếu file đọc được hoặc thiếu `QUEUE_REDIS_*` thì push tắt kèm một cảnh báo, service vẫn khởi động.
- Dependency `firebase-admin@^13.10.0` (bản 14 đòi Node 22, image đang Node 20).
- Xử lý lại outbox `FAILED`: `npm run experience:notification-outbox:retry-failed` (chạy thử, chỉ đếm) rồi thêm `-- --apply` (tuỳ chọn `--kind=`, `--limit=`).
- Commerce (phase 5): `EXPERIENCE_GRPC_URL` + `EXPERIENCE_INTERNAL_GRPC_SECRET` (tuỳ chọn, phải đi cùng nhau; thiếu thì Commerce bỏ qua sự kiện thông báo).
- Queue Redis đã `appendonly` + `noeviction`: dùng cho BullMQ và Pub/Sub.
- Không đổi Cloudflare; heartbeat 25 giây.

## 12. Blockers

- Firebase project + service account + app mobile (phase 3).
- Plan audit log (đang làm) thêm Redis cho Gateway — phase 2 dùng lại, nên làm sau khi audit log merge.

## 13. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Phase 1 + 2 (worktree `wt/ntf`, nhánh `feat/platform-notification-inbox`) | Migration `20261210160000_platform_notification_inbox` (sửa `notifications`: `event_id`, `data_json`, `deleted_at`, `inbox_visible`, index hộp thư/unread/retention; thêm `notification_deliveries`, `push_devices`, `notification_outbox`; backfill dòng cũ). `EnqueueNotification` ghi 1 thông báo + delivery EMAIL (template, queue, retry, sweeper giữ nguyên; job id = delivery id). RPC mới `GetOwnNotification`, `CountOwnUnreadNotifications`, `MarkOwnNotificationUnread`, `DeleteOwnNotification`; list thêm `cursor`/`status`/`next_cursor`. Gateway bỏ `DELIVERY_ACCEPT`, mở cho mọi user đã đăng nhập (chủ sở hữu, người khác 404); giữ `POST read-all` và `page` (deprecated) một bản. SSE `GET /notifications/stream` + Redis Pub/Sub `memora:notifications:v1` (publish trực tiếp sau khi ghi, sau port). Retention 180 ngày qua port, worker hằng ngày. | `npm run verify -- --build`: 8/8 PASS, boot 370 operations (dev 364). Jest 20 test mới (fake Prisma in-memory, fake Redis) PASS, user chốt giữ lại trong repo. Chưa chạy: migration trên DB thật, Redis thật (rớt/nối lại), qua Cloudflare Tunnel, FE fetch-SSE. |
| 10/12/2026 | Merge sau audit/cấu hình | Thêm khoá `NOTIFICATION_RETENTION_DAYS` (30–730, mặc định 180, nhóm `NOTIFICATION`) vào registry và seed trong migration `20261210160000`; retention đọc qua `SystemConfigurationValueReader` của Experience (không có dòng hợp lệ → mặc định). | `npm run verify -- --build` 8/8 PASS, jest 532, boot 371 operations |
| 10/12/2026 | Phase 5 (worktree `wt/ntfevt`, nhánh `feat/platform-notification-events`) | 12 mã chỉ-hộp-thư + template tiếng Việt (bảng ở phase 5). Experience: `isEmailDelivered()`, `recipient_email` tuỳ chọn cho mã chỉ-hộp-thư, thiếu người nhận có tài khoản → `NOTIFICATION_MISSING_RECIPIENT`. Commerce: client gRPC Experience mới (`ExperienceGrpcModule`, env `EXPERIENCE_GRPC_URL`/`EXPERIENCE_INTERNAL_GRPC_SECRET`), port `CUSTOMER_NOTIFIER`. Operations: 3 loại sự kiện mới trên outbox `fulfillment_events`. Proto chỉ đổi comment; contract `recipientEmail` thành tuỳ chọn. Không đổi Prisma schema, không endpoint mới. | `npm run verify -- --build` 8/8 PASS, jest 553 (21 test mới: Experience 3, Commerce 10, Operations 8; giữ trong repo), boot 371 operations. Chưa chạy: gọi gRPC thật Commerce/Operations → Experience, boot Commerce/Operations (DI chỉ kiểm qua typecheck/test), DB thật, chưa thêm 2 biến env vào `deploy/secrets/commerce.env.example` và `.env.example` (file env cần dev duyệt). |
| 10/12/2026 | Phase 3 + 4 (worktree `wt/ntfpush`, nhánh `feat/platform-notification-push-outbox`) | Migration `20261211100000_platform_notification_push_outbox` (chỉ thêm: `notification_outbox.last_error`, `processed_at` + index DONE; `push_devices.customer_identity_id` + index; index delivery FAILED). Mọi lần ghi (`EnqueueNotification`, thông báo shipper, read/unread/read-all/delete) ghi `notifications` + `notification_deliveries` + `notification_outbox` trong một transaction; bỏ publish/enqueue trực tiếp sau commit. Dispatcher chạy liên tục trên mọi instance: claim `FOR UPDATE SKIP LOCKED` + `locked_by`/`locked_until` 30 giây, mỗi dòng độc lập (timeout 10 giây), lỗi thì `attempts+1` và chờ 5 s, 10 s… tối đa 10 phút, quá 10 lần `FAILED` + cảnh báo có `notificationId`; dọn `DONE` > 7 ngày mỗi giờ; log tổng hợp 5 phút (outbox PENDING/FAILED, delivery FAILED 24 giờ). Sweeper quét `notification_deliveries` cho EMAIL và PUSH. FCM: `firebase-admin` 13, queue `platform-push` (jobId = delivery id, 5 lần, backoff), mỗi thiết bị một delivery; lỗi token → thiết bị `active=false`, delivery `SKIPPED`; lỗi tạm → retry; payload chỉ title/body + id. Thiết bị chuyển chủ hoặc thông báo bị xoá trước khi gửi → `SKIPPED`. RPC `RegisterOwnPushDevice`, `UnregisterOwnPushDevice`; Gateway `POST /notifications/devices`, `DELETE /notifications/devices/:installationId`. Chỗ quyết định kênh EMAIL/PUSH duy nhất: `EnqueueNotificationUseCase.deliveryChannels` (luật inbox-only của phase 5 gắn vào đây). | `npm run verify -- --build`: 8/8 PASS, jest 556 (thêm 24: 21 Experience, 3 Gateway), boot 373 operations. `npx nest build experience-service` PASS (`firebase-admin` là external). Experience khởi động thử với DB không kết nối được, `PUSH_ENABLED=true` không có credential: push tắt, outbox cảnh báo một lần, gRPC lên. Chưa chạy: Firebase thật, Redis thật, migration trên DB thật, dispatcher nhiều instance trên PostgreSQL thật, `npm install` ở repo chính (worktree dùng `node_modules` riêng). |
| 10/12/2026 | Merge phase 3+4 với phase 5 | `EnqueueNotificationUseCase.deliveryChannels` dùng `isEmailDelivered` (loại chỉ-hộp-thư không có delivery EMAIL, vẫn có PUSH khi bật); insert ghi `recipient_email` NULL rõ ràng; test phase 5 chạy dispatcher trước khi kiểm tín hiệu. Thêm `EXPERIENCE_GRPC_URL`/`EXPERIENCE_INTERNAL_GRPC_SECRET` (comment) vào `deploy/secrets/commerce.env.example`. | `npm run verify -- --build` PASS, jest 577, boot 373 operations |
