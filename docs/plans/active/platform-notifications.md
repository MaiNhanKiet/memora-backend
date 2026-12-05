# Platform notifications - email (backlog 3.11, phase 1)

Trạng thái: hạ tầng Experience đã làm (2026-12-05). Chưa có producer nào gọi.

## Phạm vi

Chỉ phía Experience: một RPC nội bộ để service khác xếp hàng một email, lưu ở `platform.notifications`, gửi bằng Resend, retry bằng BullMQ. Kênh duy nhất là email (MF03-BR30: gửi lỗi retry riêng, không chặn luồng nghiệp vụ). Không có route Gateway, không có client Gateway, không có hook ở Operations/Commerce.

## RPC

`memora.experience.v1.PlatformNotificationService/EnqueueNotification` (`proto/experience/v1/notification.proto`, contract `libs/contracts/src/experience/notification.grpc.ts`). Cần metadata nội bộ của Experience (`ExperienceInternalGrpcAuthGuard`).

Request: `dedupe_key` (1..160, `^[A-Za-z0-9:._-]+$`), `notification_type`, `recipient_email` (<=254), `recipient_user_id?`, `recipient_customer_identity_id?`, `reference_type?` (<=40), `reference_id?` (uuid), `variables` (map, <=20 mục, khóa `^[a-zA-Z][a-zA-Z0-9]{0,39}$`, giá trị <=500, không ký tự điều khiển), `scheduled_at?` (ISO-8601, rỗng = ngay, không quá 400 ngày).
Response: `notification_id`, `status`, `created` (false khi trả lại dòng cũ cùng `dedupe_key`).

## Loại thông báo và biến bắt buộc

| Mã | Biến bắt buộc | Link |
| --- | --- | --- |
| `QC_PASSED_READY_TO_SCHEDULE` | orderCode, ringLabel, actionPath | có |
| `FINAL_INVOICE_ISSUED` | orderCode, invoiceNumber, actionPath | có |
| `UNCLAIMED_REMINDER` | orderCode, ringLabel, reminderDay (3/7/14), actionPath | có |
| `UNCLAIMED_MANAGER_REVIEW` | orderCode, ringLabel, actionPath | có |
| `DELIVERY_REMINDER_D3` | orderCode, deliveryDate, timeWindow | không |
| `DELIVERY_REMINDER_D1` | orderCode, deliveryDate, timeWindow | không |
| `DELIVERY_FAILED` | orderCode, actionPath | có |
| `MEMORY_INVITATION` | inviterName, ringLabel, actionPath | có |

Mẫu tiếng Việt, văn bản thuần (không HTML), render lúc enqueue: tiêu đề vào `title` (<=200, cắt nếu dài), nội dung vào `body`. `actionPath` là đường dẫn tương đối (bắt đầu `/`, không `//`, không scheme); link tuyệt đối = `EXPERIENCE_NOTIFICATION_WEB_BASE_URL` + path. Mẫu: `domain/notification-templates.ts`.

## Mã lỗi

| gRPC | Reason |
| --- | --- |
| INVALID_ARGUMENT | `NOTIFICATION_INVALID_DEDUPE_KEY`, `_INVALID_TYPE`, `_INVALID_EMAIL`, `_INVALID_USER_ID`, `_INVALID_CUSTOMER_IDENTITY_ID`, `_INVALID_REFERENCE`, `_INVALID_VARIABLES`, `_MISSING_VARIABLE`, `_INVALID_VARIABLE`, `_INVALID_ACTION_PATH`, `_INVALID_SCHEDULE` |
| FAILED_PRECONDITION | `NOTIFICATION_LINK_NOT_CONFIGURED` (mẫu có link mà chưa cấu hình base URL) |
| ALREADY_EXISTS | `NOTIFICATION_DEDUPE_CONFLICT` (cùng `dedupe_key` nhưng khác loại hoặc khác email) |

## Gửi, retry, sweeper

- Insert `channel='EMAIL'`, `status='PENDING'`, `scheduled_at` (rỗng = now). Sau insert thêm job BullMQ `experience-notification-delivery` (jobId = id, delay = scheduled_at - now, attempts 5, backoff mũ 30s, removeOnComplete/Fail). Queue lỗi KHÔNG làm RPC lỗi (log cảnh báo, không PII).
- Worker: chỉ xử lý dòng `PENDING`; tăng `attempt_count`; gửi Resend với `Idempotency-Key` = id. Thành công: `SENT`, `sent_at`. Lỗi: chưa phải lần cuối thì ném lại để retry; lần cuối: `FAILED` + `failure_reason=EMAIL_SEND_FAILED`. Chưa cấu hình Resend: `FAILED` ngay `EMAIL_NOT_CONFIGURED`, không retry. Mọi chuyển trạng thái dùng `WHERE status='PENDING'`.
- Sweeper 5 phút/lần: dòng `PENDING` đến hạn, tạo hơn 2 phút, `attempt_count < 5`, tối đa 100, thêm lại job cùng jobId.
- Worker và sweeper chỉ chạy khi có `QUEUE_REDIS_*`.

## Migration

`apps/experience-service/prisma/migrations/20261205120000_platform_notification_delivery`: thêm `dedupe_key VARCHAR(160)` (nullable), `attempt_count INT NOT NULL DEFAULT 0`, unique index một phần trên `dedupe_key`, index một phần `(status, scheduled_at)` cho `PENDING`. Đã áp lên DB server 05/12/2026 (`prisma:experience:migrate:deploy`). CHECK baseline đã cho phép `channel='EMAIL'` và các status `PENDING/SENT/READ/FAILED`, không đổi ràng buộc nào.

## Env (tất cả tùy chọn)

`EXPERIENCE_RESEND_API_KEY` (secret), `EXPERIENCE_EMAIL_FROM`, `EXPERIENCE_NOTIFICATION_WEB_BASE_URL` (http/https, bỏ dấu `/` cuối). Placeholder ở `.env.example` và `deploy/secrets/experience.env.example`.

## Cách Duy gọi

- Service gọi cần `EXPERIENCE_GRPC_URL` + `EXPERIENCE_INTERNAL_GRPC_SECRET` (cùng cách kết nối outbound Operations -> Commerce, qua `OutboundGrpcConnection`).
- Gọi SAU KHI transaction nghiệp vụ commit. Lỗi gọi không được chặn luồng nghiệp vụ (bắt và log).
- `dedupe_key` theo quy ước, ví dụ `QC_PASSED:<orderId>`, `UNCLAIMED_REMINDER:<orderId>:7`. Gọi lại cùng key + loại + email là an toàn (`created=false`).
- Không log email hoặc variables.

## Chưa làm

- Producer ở Operations/Commerce, route và client Gateway.
- D-3/D-1 phụ thuộc 3.1 (lịch giao); `DELIVERY_FAILED` phụ thuộc 3.8; `MEMORY_INVITATION` phụ thuộc 4.14.
- Mốc (anchor) của job nhắc "chưa nhận" chưa quyết.
- Chưa kiểm thử thật với Resend, Redis, Postgres, gRPC.
