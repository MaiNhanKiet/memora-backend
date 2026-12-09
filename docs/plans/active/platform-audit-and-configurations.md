# Audit log thao tác người dùng và cấu hình hệ thống tập trung (Experience `platform`)

## 1. Thông tin

- Domain / service: `platform` / Experience; Gateway; Operations (đọc cấu hình); contracts
- Trạng thái plan: APPROVED (user duyệt toàn bộ mục 6 ngày 10/12/2026)
- Thay plan `operational-settings-expansion.md` (bảng cấu hình riêng của Operations, đã dừng giữa chừng)
- Nhánh dự kiến: `feat/platform-configurations` (phần A), `feat/platform-audit-log` (phần B), cả hai từ `origin/dev`

## 2. Đã chốt với user (10/12/2026)

| # | Quyết định |
|---|---|
| D1 | `platform` vẫn thuộc Experience. `audit_logs` và `system_configurations` ở Experience như kiến trúc đã duyệt (`docs/architecture/memora-backend-4-service.md` mục Platform). |
| D2 | Gom cấu hình về `platform.system_configurations`. Bảng `fulfillment.operational_settings` của Operations (B3, B8) chuyển sang đây. |
| D3 | Bộ khoá: 2 khoá B3/B8 hiện có + 9 khoá vận hành giao hàng đã chốt hôm trước + thời gian giữ audit log. Chính sách Leader và thông số Commerce/Experience vẫn giữ trong code. |
| D4 | Đổi cấu hình chỉ áp cho thao tác sau khi đổi; hạn đã tính (giữ chỗ, mốc nhắc) giữ nguyên. |
| D5 | Audit ghi mọi thao tác ghi (POST/PUT/PATCH/DELETE) của mọi người dùng. |
| D6 | Mỗi dòng audit lưu body đã che dữ liệu nhạy cảm, tối đa 4 KB. |
| D7 | Ghi audit không chặn thao tác; Gateway đẩy vào queue Redis (BullMQ), worker Experience ghi DB. |
| D8 | Admin xem toàn bộ audit; giữ 1 năm. |

## 3. Hiện trạng

- `platform.system_configurations`: có cột `config_key`, `config_value_json`, `value_type`, `version_no` (unique theo key + version), `status`, `effective_from/to`, `updated_by_user_id`. **0 dòng, chưa có code dùng.**
- `platform.audit_logs`: có cột actor (user / customer identity), `action`, `entity_type`, `entity_id`, `request_id`, `trace_id`, `result_status`, `change_summary_json`, `metadata_json`, `ip_address`, `user_agent`. RPC `RecordAuditEvent`, `ListAuditLogs` và route `GET /admin/audit-logs` (`IAM_SECURITY_AUDIT_READ`) đã có. **Không nơi nào gọi `RecordAuditEvent`; production 0 dòng.**
- `fulfillment.operational_settings` (Operations): 2 khoá, production `DELIVERY_BOOKABLE_CAPACITY_RATIO = 0.85`, `REDELIVERY_FEE_VND = 30000`, chưa có lần đổi nào. Route `GET/PUT /admin/operational-settings` (sửa: `SYSTEM_SETTINGS_MANAGE`). Operations đọc trong transaction của quyết định (`read-operational-settings.ts`).
- Operations đã có gRPC client sang Experience (`apps/operations-service/src/modules/shared/experience-grpc/`).
- Gateway không kết nối Redis. Queue Redis đã có cho các service (`libs/config/src/env/queue-redis.env.ts`).
- IAM giữ `iam.security_audit_events` (đăng nhập, đổi quyền; 120 dòng) — không đổi.

## 4. Phần A — Cấu hình tập trung

### A1. Danh mục khoá (contracts, một registry dùng chung)

Mỗi khoá: `key`, `group`, `valueType` (`NUMBER` | `TIME` | `EMAIL`), mặc định, giới hạn, mô tả. Experience validate khi ghi; service đọc dùng cùng registry để rơi về mặc định.

| Khoá | Nhóm | Kiểu | Mặc định | Giới hạn |
|---|---|---|---|---|
| `DELIVERY_BOOKABLE_CAPACITY_RATIO` | DELIVERY | NUMBER | 0.85 | 0.5–1.0, 2 chữ số thập phân |
| `REDELIVERY_FEE_VND` | DELIVERY | NUMBER | 30000 | 0–500000, số nguyên |
| `DELIVERY_BOOKING_CUTOFF_TIME` | DELIVERY | TIME | 15:00 | 08:00–20:00, bước 15 phút |
| `DELIVERY_HOLD_HOURS` | DELIVERY | NUMBER | 24 | 1–48 |
| `DELIVERY_HOLD_REMINDER_HOURS` | DELIVERY | NUMBER | 12 | 0–47, < giữ chỗ; 0 = không nhắc |
| `DELIVERY_BOOKING_WINDOW_DAYS` | DELIVERY | NUMBER | 30 | 7–90 |
| `ROUTE_DEPARTURE_TIME` | ROUTE | TIME | 08:00 | 05:00–12:00, bước 15 phút |
| `ROUTE_FIRST_STOP_MAX_MINUTES` | ROUTE | NUMBER | 60 | 15–180 |
| `ROUTE_SERVICE_MINUTES_PER_STOP` | ROUTE | NUMBER | 10 | 5–60 |
| `ROUTE_MAX_DURATION_HOURS` | ROUTE | NUMBER | 8.5 | 4–12, bước 0,5 |
| `MANAGER_ALERT_EMAIL` | NOTIFICATION | EMAIL | rỗng (= env `OPERATIONS_PICKUP_MANAGER_EMAIL`) | email hợp lệ hoặc rỗng |
| `AUDIT_LOG_RETENTION_DAYS` | AUDIT | NUMBER | 365 | 90–1825 |

### A2. Lưu trữ và lịch sử

- Mỗi lần đổi thêm một dòng `version_no + 1` trạng thái `ACTIVE`, dòng cũ chuyển `INACTIVE` (CHECK hiện có: `DRAFT`, `ACTIVE`, `INACTIVE`) và có `effective_to`. Lịch sử = các version. Ghi trong một transaction khoá theo khoá cấu hình.
- Ghi: `expectedVersion` (lệch thì `409 SYSTEM_CONFIGURATION_CONFLICT`), `requestId` để gửi lại an toàn; sai giá trị `400 SYSTEM_CONFIGURATION_INVALID_VALUE`; khoá lạ `404 SYSTEM_CONFIGURATION_NOT_FOUND`. Ràng buộc chéo giữ chỗ/nhắc như A1.
- Migration Experience: seed 12 khoá với giá trị ở A1, riêng B3/B8 lấy đúng giá trị đang chạy (0.85, 30000). `ON CONFLICT DO NOTHING`. Thêm unique index một phần `(config_key) WHERE status = 'ACTIVE'` (baseline chưa có).

### A3. API (Gateway, `platform`)

| Route | Quyền | Mô tả |
|---|---|---|
| `GET /admin/system-configurations?group=` | như quyền xem của route settings hiện có | Danh sách khoá: `key`, `group`, `valueType`, `value`, `default`, `min`, `max`, `description`, `version`, `updatedAt`, `updatedByUserId` |
| `PUT /admin/system-configurations/{key}` | `SYSTEM_SETTINGS_MANAGE` | `{ value, expectedVersion, requestId }` |
| `GET /admin/system-configurations/{key}/history` | như GET | Các version cũ, mới nhất trước |

`/admin/operational-settings` (đã release): **bỏ ngay trong bản này** (user đổi quyết định 10/12/2026, thay mục 6.1). Gỡ luôn RPC `OperationalSettingService` của Operations và kiểu contract đi kèm (proto ghi chú không dùng lại tên). Bảng `fulfillment.operational_settings` / `_changes` giữ nguyên, không xoá.

### A4. Service khác đọc cấu hình

- RPC mới ở Experience `GetSystemConfigurations { keys[] }`.
- Operations: một reader dùng chung, cache 60 giây; Experience lỗi thì dùng giá trị đọc được lần cuối; chưa từng đọc được thì dùng mặc định registry và log cảnh báo. Không chặn đặt lịch, chuyến, giao lại.
- Hệ quả: giá trị đọc trước transaction (không còn đọc trong transaction như B3/B8 hiện nay); Admin đổi thì tối đa 60 giây sau mới có hiệu lực.
- Thay toàn bộ chỗ đang cố định trong code của 9 khoá mới (danh sách vị trí trong `operational-settings-expansion.md` mục 4) và chỗ đọc B3/B8.
- Mốc nhắc giữ chỗ: nếu đang tính lúc gửi từ `payment_deadline_at − 12h` thì lưu mốc nhắc vào lịch lúc đặt (cột mới, backfill lịch đang giữ) để D4 đúng.
- Bảng `fulfillment.operational_settings` / `_changes`: ngừng dùng, **không xoá** trong bản này.

## 5. Phần B — Audit log thao tác người dùng

### B1. Ghi ở Gateway

- Interceptor toàn cục chạy sau khi xử lý xong (thành công hoặc lỗi) cho POST/PUT/PATCH/DELETE.
- Loại trừ: webhook PayOS và callback bên ngoài, health, route nội bộ, và nhóm `/auth/*` (đăng nhập, refresh, đăng ký, OTP, đổi mật khẩu) vì IAM đã ghi `security_audit_events` và body chứa thông tin đăng nhập — **Đề xuất**.
- Dòng audit:
  - Actor: `actor_user_id` từ token đã xác thực; khách vãng lai: `actor_customer_identity_id` nếu có, không thì để trống và ghi loại phiên trong metadata. Không lấy actor từ body hay header client.
  - `action`: `METHOD + route template` (ví dụ `POST /orders/:orderId/cancel`), cắt 100 ký tự; route đầy đủ trong metadata.
  - `entity_type`: đoạn tài nguyên đầu sau `admin/` (ví dụ `orders`); `entity_id`: tham số UUID cuối trên URL.
  - `result_status`: `SUCCESS` (2xx) hoặc `FAILURE`; metadata thêm `httpStatus`, mã lỗi ổn định, `durationMs`, roles lúc thao tác.
  - `request_id`, `trace_id`, `ip_address`, `user_agent` (≤ 500 ký tự).
  - **Không bao giờ lưu đường dẫn thật hay query string**: chỉ lưu route template. Một số đường dẫn chứa bí mật (ví dụ `POST /memory/access/:accessSessionId/unlock`). `entity_id` chỉ lấy tham số là UUID và không thuộc danh sách tham số bí mật (`accessSessionId`, `sessionToken`, `token`, `invitationToken`, `code`).
  - **Không lưu header** ngoài user agent (không lưu `Authorization`, `X-Guest-Session`, `X-Memory-Unlock`, cookie).
  - `change_summary_json`: body đã che — thay bằng `"[REDACTED]"` mọi khoá (không phân biệt hoa thường, mọi cấp) trong danh sách: `password`, `newPassword`, `currentPassword`, `confirmPassword`, `pin`, `newPin`, `otp`, `otpCode`, `token`, `accessToken`, `refreshToken`, `invitationToken`, `unlockToken`, `secret`, `authorization`, `accountNumber`, `bankAccountNumber`, `cardNumber`, `signature`, `checksum`. Multipart: chỉ tên field, tên file, MIME, kích thước. JSON > 4 KB: cắt và đánh dấu `truncated`.
- Không ghi lỗi 401 trước khi xác thực (không có actor) — **Đề xuất**.

### B2. Hàng đợi

- Gateway thêm kết nối queue Redis (env `QUEUE_REDIS_*` trong `gateway.env` + compose), producer BullMQ hàng đợi `platform-audit`.
- Mỗi sự kiện có `auditId` (UUID tạo ở Gateway) làm jobId và id dòng → worker ghi `ON CONFLICT DO NOTHING`, không trùng khi gửi lại.
- Redis không nhận được: không chặn request, log lỗi kèm `requestId` (mất sự kiện đó) — **Đề xuất**.
- Worker Experience: ghi `audit_logs`, thử lại 5 lần có giãn cách; job hỏng giữ lại trong BullMQ để xem.

### B3. Giữ và đọc

- Worker Experience chạy hằng ngày xoá dòng quá `AUDIT_LOG_RETENTION_DAYS` (đọc từ phần A), xoá theo lô.
- `GET /admin/audit-logs` (giữ quyền `IAM_SECURITY_AUDIT_READ`): thêm lọc `entityId`, `actorCustomerIdentityId`; response thêm `actorCustomerIdentityId`, `ipAddress`, `userAgent`.
- Index (baseline chưa có index nào cho bảng này): `created_at`, `(actor_user_id, created_at)`, `(actor_customer_identity_id, created_at)`, `(entity_type, entity_id, created_at)`.
- Audit log không bị xoá theo yêu cầu quyền dữ liệu (lưu vết hệ thống, có hạn giữ 1 năm); xuất dữ liệu cá nhân không gồm audit — APPROVED.

### B4. Gộp audit bảo mật IAM vào `platform.audit_logs` (user bổ sung 10/12, APPROVED)

- IAM đẩy mọi sự kiện bảo mật đang ghi vào `iam.security_audit_events` (đăng nhập, đăng ký, đổi mật khẩu, gán/thu hồi vai trò, cấp/thu quyền của vai trò, đổi trạng thái tài khoản, liên kết/huỷ liên kết Google, liên kết danh tính khách, tạo danh tính chính) vào cùng hàng đợi `platform-audit`, bất đồng bộ, sau khi transaction commit; queue lỗi thì log lỗi và tiếp tục, không chặn luồng đăng nhập. IAM hiện chỉ ghi kết quả thành công (không có sự kiện đăng nhập sai/khoá tài khoản).
- Id sự kiện bảo mật (UUID tạo ở IAM) = `auditId` = id dòng → không trùng.
- Ánh xạ: `action` = loại sự kiện (`login`, `role_assigned`, ...); `entity_type` = `iam_user`; `entity_id` = user bị tác động; `actor_user_id` = người thao tác (Admin trong metadata nếu có, chính user với thao tác tự làm, trống khi IAM không biết); `result_status` = `SUCCESS`/`FAILURE`; metadata = `source: iam`, `outcome`, `details` (chỉ chuỗi, đã lọc khoá/giá trị nhạy cảm như hiện nay). IAM chưa có IP/user agent cho sự kiện này.
- Rà soát: ngoài route Admin xem lịch sử, không logic nghiệp vụ nào đọc `security_audit_events` (không đếm đăng nhập sai, không khoá, không rate limit) → **ngừng ghi bảng này**; không xoá bảng trong bản này.
- IAM cần env queue Redis riêng (`QUEUE_REDIS_*`); `IAM_REDIS_*` là Redis phiên (DB 0), không phải Redis hàng đợi (DB 2).
- Dữ liệu cũ (~120 dòng): lệnh một lần `npm run iam:security-audit:backfill` (chạy thử mặc định, `--apply` để đẩy), đẩy từng dòng với id làm `auditId`, chạy lại an toàn. Experience không đọc schema `iam`.
- `GET /admin/users/{userId}/security-audit-events` (giữ quyền `IAM_SECURITY_AUDIT_READ`, giữ dạng response): Gateway kiểm tra user tồn tại qua IAM (404 như cũ) rồi đọc `platform.audit_logs` qua Experience `ListAuditLogs` lọc `entity_type = iam_user`, `entity_id = userId`.
- Gateway vẫn bỏ qua `/auth/*` để không ghi trùng.

## 6. Cần user duyệt

Tất cả mục dưới đây đã được user duyệt ngày 10/12/2026.

1. ~~Giữ `/admin/operational-settings` chạy song song một bản (A3).~~ Đổi 10/12/2026: bỏ route cũ ngay, chỉ còn `/admin/system-configurations`.
2. Đọc cấu hình qua gRPC + cache 60 giây + giá trị dự phòng; đổi có hiệu lực sau tối đa 60 giây (A4).
3. Không ghi audit cho `/auth/*` (đã có ở IAM) và lỗi 401 chưa xác thực (B1).
4. Redis sập thì mất sự kiện audit lúc đó, không chặn thao tác, log lỗi kèm `requestId` (B2).
5. Audit không bị xoá theo yêu cầu quyền dữ liệu và không nằm trong file xuất dữ liệu (B3).
6. Danh sách khoá bị che trong body (B1).
7. Thêm env `QUEUE_REDIS_*` cho Gateway trên server trước khi release phần B.
8. Gộp audit bảo mật IAM vào `platform.audit_logs`, ngừng ghi `iam.security_audit_events`, backfill một lần, route xem lịch sử bảo mật đọc từ Experience; IAM thêm env `QUEUE_REDIS_*` (B4).
9. Chốt sau triển khai (10/12/2026): đồng ý cột `request_id` (A2); giờ chốt đặt lịch giữ `15:00` (server không đặt giờ khác); không ghi audit cho 403 do guard; giữ test của tính năng trong repo.

## 7. Thứ tự làm

1. Phần A (cấu hình) trước, vì phần B dùng `AUDIT_LOG_RETENTION_DAYS`.
2. Phần B.
3. Mỗi phần: test, `npm run verify -- --build`, merge riêng.

## 8. Test chính

- [ ] A: validate từng khoá, kiểu, ràng buộc chéo, `expectedVersion` lệch, `requestId` lặp; lịch sử version; Operations dùng cache, Experience lỗi vẫn đặt lịch được bằng giá trị cuối/mặc định; route cũ vẫn chạy.
- [ ] A: giữ chỗ/nhắc của lịch đặt trước khi đổi không đổi.
- [ ] B: interceptor ghi đúng actor, action, entity, kết quả, che khoá nhạy cảm ở mọi cấp, cắt 4 KB, bỏ qua route loại trừ, không chặn khi queue lỗi; worker không ghi trùng; xoá theo hạn giữ.

## 9. Kết quả rà lại trước triển khai (10/12)

- `system_configurations`: CHECK `status` là `DRAFT`/`ACTIVE`/`INACTIVE`, `version_no >= 1`; chỉ có unique `(config_key, version_no)` → thêm unique một phần cho `ACTIVE` (A2).
- `audit_logs`: baseline không có index → thêm (B3).
- Gateway đã có 2 interceptor toàn cục (`LoggingInterceptor`, `ResponseTransformInterceptor`) trong `apps/api-gateway/src/app.module.ts`; interceptor audit thêm cạnh đó, phải lấy được mã HTTP và mã lỗi cuối cùng kể cả khi exception filter xử lý.
- Route loại trừ: `payments` webhook (`payments-webhook.controller.ts`), `health`, `auth` (3 controller). Có 41 route `@Public()` khác: vẫn ghi nếu là thao tác ghi (actor có thể trống).
- Có route mang bí mật trên đường dẫn (`memory/access/:accessSessionId/unlock`) → chỉ lưu route template (B1).
- Phần A và B làm song song ở 2 worktree; phần B đọc hạn giữ qua một port có mặc định 365 ngày, nối vào cấu hình tập trung sau khi phần A merge.
- Interceptor toàn cục chỉ chạy khi guard cho qua: lỗi 401/403 do guard trả không đi qua interceptor. 401 trước xác thực không ghi (đã duyệt); 403 do `PermissionsGuard`/`RolesGuard` cũng không ghi (user chốt 10/12/2026).
- IAM (B4): `security_audit_events` chỉ được đọc bởi `SecurityAuditAdminService.listUserEvents` (route Admin); `deleteWithAssignments` xoá sự kiện khi huỷ đăng ký vừa tạo. Ghi bảng nằm trong transaction ở 6 nơi (repository user, user-role, customer-identity; service user-admin, user-role-admin) → chuyển sang đẩy queue sau khi commit.
- IAM chưa ghi IP/user agent và chưa ghi đăng nhập thất bại; B4 giữ nguyên phạm vi sự kiện hiện có.

## 10. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Phần A (A1–A4) trên `feat/platform-configurations` | Registry 12 khoá (`libs/contracts/src/experience/system-configuration.registry.ts`); Experience `PlatformConfigurationService` (List/Update/History/Get) + migration `20261210140000_platform_system_configurations` (cột `request_id`, unique ACTIVE theo khoá, unique `request_id`, seed 12 khoá); Gateway `GET/PUT /admin/system-configurations`, `GET .../{key}/history`; Operations đọc qua `SystemConfigurationReader` (cache 60 s, giá trị cuối / mặc định), thay 9 hằng số + B3/B8. Đã gỡ `/admin/operational-settings` và RPC `OperationalSettingService` (user đổi mục 6.1); bảng Operations giữ nguyên. Mốc nhắc giữ chỗ đã được lưu lúc đặt (`fulfillment_events.due_at` của `DELIVERY_HOLD_REMINDER`) nên không cần cột/migration Operations. Chưa chạy migration trên DB nào. | `npm run verify -- --build`: typecheck, lint, jest (36 suites, 472 tests), proto, boundaries, guardrails, boot (365 operations), build đều PASS |
| 10/12/2026 | Phần B (B1–B4) | IMPLEMENTED (`feat/platform-audit-log`, chưa deploy). Gateway: `PlatformAuditInterceptor` toàn cục đứng đầu, ghi khi response `finish`/`close` (status cuối sau exception filter, mã lỗi từ exception bắt bằng `catchError`), loại `/auth/*`, PayOS webhook, health, 401 không actor; che body theo danh sách B1, multipart/binary chỉ metadata, cắt 4 KB; producer BullMQ `platform-audit` lazy, lỗi Redis log `requestId` và bỏ sự kiện. Experience: worker (5 lần, backoff, `ON CONFLICT DO NOTHING` theo auditId), purge hằng ngày theo lô qua port `AUDIT_RETENTION_POLICY` (mặc định 365, kẹp 90–1825, chờ nối `AUDIT_LOG_RETENTION_DAYS` của phần A), migration `20261210150000_platform_audit_log_indexes`, lọc `entityId`/`actorCustomerIdentityId`, response thêm `actorCustomerIdentityId`/`ipAddress`/`userAgent` (proto additive). IAM (B4): ngừng ghi `security_audit_events`, đẩy queue sau commit, `npm run iam:security-audit:backfill [-- --apply]`; route `/admin/users/{userId}/security-audit-events` đọc Experience. Lệch: không ghi `roles` (Gateway không có vai trò trong principal), `trace_id` trống (chưa có tracing), 403 của guard không ghi | `npm run verify -- --build` PASS toàn bộ (jest 411 pass, boundaries 0 finding, boot 364 operations); boot thử với `QUEUE_REDIS_*` trỏ cổng đóng: health 200, POST trả 400 trong 48 ms, log "Audit event lost requestId=…". CHƯA CHẠY: Redis/BullMQ thật, migration trên DB thật, backfill thật, E2E HTTP→Experience |
