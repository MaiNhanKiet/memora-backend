# Plan E · Hộp thư gửi đi (outbox) cho thông báo của Commerce

## 1. Thông tin

- Domain: `ordering` (Commerce), kèm một helper kỹ thuật trong `libs/`.
- Service: Commerce. Experience không đổi; vẫn nhận qua `EnqueueNotification`, chống trùng theo `dedupeKey`.
- Trạng thái: **APPROVED**, đã triển khai và release `main@7345943` (10/12/2026). Migration `20261211100000_ordering_notification_outbox` đã chạy trên production.
- Bối cảnh:
  - Commerce hiện gọi thẳng Experience sau khi commit, theo kiểu gửi xong bỏ (`void notifier.notify(...)`). Experience lỗi đúng lúc đó, hoặc Commerce restart, thì mất thông báo, không gửi lại.
  - Operations đã dùng bảng sự kiện (`fulfillment_events`) cùng worker. Experience đã dùng `notification_outbox` cùng BullMQ.
  - Mobile nêu vấn đề này ở mục X-04 của file 3 app.

## 2. Quyết định đã chốt (10/12/2026)

| Mã | Quyết định |
|---|---|
| E-1 | **Chuẩn chung:** mọi service cần thông báo đều **gọi Experience** (`EnqueueNotification`). Thông báo chỉ được **gom về một chỗ là schema `platform`** của Experience (`platform.notifications`, `platform.notification_deliveries`, `platform.notification_outbox`); không service nào giữ thông báo riêng.<br>Để không mất khi Experience lỗi hoặc đang deploy, service gửi ghi một dòng **chờ gửi tạm thời** vào bảng của chính nó, trong cùng giao dịch với việc chính. Một worker chuyển dòng đó sang Experience và thử lại đến khi được; gửi xong thì dòng được đánh dấu và tự xoá sau 30 ngày.<br>**Không dùng RabbitMQ**, không thêm hạ tầng. |
| E-2 | Phần lặp lại của worker (đọc theo lô, thử lại, giãn thời gian, đánh dấu FAILED, dọn dẹp) viết thành **helper kỹ thuật dùng chung trong `libs/`**, không chứa Prisma hay nghiệp vụ. Commerce dùng trước. Operations giữ `fulfillment_events` đang chạy ổn; khi nào cần mới chuyển. |
| E-3 | Thử lại **tối đa 10 lần**, giãn dần: 30 giây, 1, 2, 4… phút, trần 1 giờ. Hết lượt thì `FAILED` kèm log cảnh báo. |
| E-4 | Xoá dòng `SENT` sau **30 ngày**. Dòng `FAILED` giữ lại để xử lý tay. |

Lý do không gom thẳng vào bảng của Experience: việc ghi đơn và việc ghi thông báo nằm ở 2 DB khác nhau, nên không thể chung một giao dịch. Hộp thư gửi đi phải nằm cùng DB với việc chính. Bảng này chỉ là nơi giữ tạm; bảng thông báo vẫn là của Experience.

## 3. Việc cần làm

### 3.1 Helper chung (`libs/common` hoặc thư viện kỹ thuật phù hợp)

| # | Việc |
|---|---|
| H-1 | `OutboxRelay`: vòng lặp theo timer (bật khi khởi động, dừng khi tắt). Mỗi vòng:<br>• gọi port do service cung cấp để **lấy một lô dòng đến hạn** (`claimDue(limit)`; service tự dùng `FOR UPDATE SKIP LOCKED`);<br>• gọi `send(row)` cho từng dòng;<br>• báo kết quả `markSent` / `markRetry(nextAttemptAt, error)` / `markFailed(error)`.<br>Không import Prisma, không chứa nghiệp vụ. |
| H-2 | `nextRetryDelay(attempt)`: 30 giây × 2^n, trần 1 giờ, tối đa 10 lần (cấu hình được qua tham số). |
| H-3 | Phân loại lỗi: lỗi **tạm** (gRPC `UNAVAILABLE`, `DEADLINE_EXCEEDED`, `RESOURCE_EXHAUSTED`, `INTERNAL`, mất kết nối) thì thử lại; lỗi **vĩnh viễn** (`INVALID_ARGUMENT`, `NOT_FOUND`, `FAILED_PRECONDITION`, xung đột `dedupeKey`) thì `FAILED` ngay. Service ghi đè được cách phân loại. |
| H-4 | Hook dọn dẹp chạy mỗi ngày: gọi `purgeSentBefore(now - 30 ngày)`. |
| H-5 | Test đơn vị: giãn thời gian, phân loại lỗi, dừng sạch khi tắt module, không chạy chồng hai vòng cùng lúc. |

### 3.2 Commerce

| # | Việc | Ghi chú kỹ thuật |
|---|---|---|
| C-1 | **Migration** `ordering.notification_outbox`: `id uuid`, `event_id text UNIQUE` (= `dedupeKey`), `notification_type text`, `subject_kind text` (`ORDER` / `PAYMENT_TRANSACTION`), `subject_id uuid`, `variables jsonb`, `status text` (`PENDING` / `SENT` / `FAILED`), `attempts int`, `next_attempt_at timestamptz`, `last_error text`, `created_at`, `sent_at`. Index `(status, next_attempt_at)`. | Chỉ thêm bảng mới. Ghi trùng `event_id` thì bỏ qua (`ON CONFLICT DO NOTHING`), giữ đúng nghĩa của `eventId` hiện có. |
| C-2 | Ghi outbox **trong cùng giao dịch** với chuyển trạng thái. Thay **7 chỗ** đang `void notifier.notify(...)`. | Các file: `apply-ring-item-review-transition.use-case.ts:103`, `customer-notifier.port.ts:77`, `final-quote.use-cases.ts:215`, `order-cancellation.use-cases.ts:233`, `order-lifecycle.use-cases.ts:27`, `order-payment-actions.use-cases.ts:98`, `prisma-ordering.repository.ts:437`.<br>Hiện việc gọi nằm **sau** commit, ở tầng use case. Cần đưa notice vào method repository đang mở giao dịch: repository nhận danh sách notice, hoặc một writer theo giao dịch, rồi insert trong cùng `tx`. Use case không import Prisma. Chỗ nào chuyển trạng thái nằm trong use case khác thì nêu rõ trong báo cáo. |
| C-3 | Worker chuyển tiếp dùng `OutboxRelay`. `send(row)` dùng lại logic của `ExperienceCustomerNotifier`: tìm người nhận **lúc gửi** (chủ đơn, hoặc chủ claim qua Operations), gọi `EnqueueNotification`. | Không tìm thấy người nhận thì `FAILED` (lỗi vĩnh viễn). Experience chưa cấu hình (`isConfigured = false`) thì giữ `PENDING`, không đốt lượt thử. Chạy được nhiều instance song song nhờ `SKIP LOCKED`. |
| C-4 | Port `CustomerNotifier` đổi nghĩa: từ "gửi ngay" thành "ghi vào outbox". Bỏ chú thích "Commerce has no outbox". | Giữ type `CustomerNotice` và quy tắc `eventId`. |
| C-5 | Dọn dẹp: xoá `SENT` cũ hơn 30 ngày; giữ `FAILED`. | Qua hook H-4. |
| C-6 | Quan sát: log cảnh báo khi một dòng chuyển `FAILED`. Readiness của Commerce **không** phụ thuộc outbox. | Đếm `PENDING` quá hạn và `FAILED` để tra bằng SQL; không thêm API. |

### 3.3 Không làm trong plan này

- Chuyển Operations (`fulfillment_events`) sang helper chung.
- Cảnh báo trễ SLA claim (Operations gọi thẳng Experience trong job quét định kỳ).
- Job tự hoàn tất bước vật tư bị treo (`STEP_COMPLETION_PENDING`).
- Thay đổi Experience hoặc API công khai. FE/Mobile không phải làm gì.

## 4. Thứ tự

1. H-1…H-5 (helper và test).
2. C-1 (migration), C-2 + C-4 (ghi trong giao dịch), C-3 (worker), C-5, C-6.
3. Release: sao lưu DB, chạy thử migration trên DB tạm, chạy migration thật, merge `dev` vào `main`.

## 5. Test chính

- [ ] Chuyển trạng thái thành công thì có đúng 1 dòng outbox; chuyển trạng thái rollback thì không có dòng nào.
- [ ] Ghi lại cùng `eventId` không tạo dòng thứ hai.
- [ ] Experience trả `UNAVAILABLE`: dòng giữ `PENDING`, `attempts` tăng, `next_attempt_at` giãn đúng; đến lần thứ 10 thì `FAILED`.
- [ ] Lỗi vĩnh viễn: `FAILED` ngay, có log cảnh báo.
- [ ] Hai worker chạy song song không gửi trùng một dòng (`SKIP LOCKED`); Experience vẫn chống trùng theo `dedupeKey`.
- [ ] Dọn dẹp chỉ xoá `SENT` cũ hơn 30 ngày.
- [ ] Hành vi người dùng thấy không đổi: cùng loại thông báo, cùng nội dung, chỉ có thể trễ vài giây.

## 6. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Chốt cơ chế | E-1…E-4 | Chat |
| 10/12/2026 | Triển khai + release | 1 agent Opus; verify 849 test; chạy thử migration trên DB tạm rồi DB thật (sao lưu `memora-20261210-pre-outbox-release.dump`); `commerce_app` có đủ quyền DML trên bảng; release `main@7345943` | Commit `f1318cf` |

## 7. Chi tiết đã chọn khi triển khai

- **Helper `OutboxRelay`** trong `libs/common/src/outbox/outbox-relay.ts`:
  - Service cung cấp port `OutboxRelayStore` (`claimDue`, `markSent`, `markRetry`, `markFailed`, `purgeSentBefore`).
  - Mỗi vòng lấy 20 dòng, chạy 5 giây/lần. Dòng đang gửi được "khoá thuê" 5 phút. Hai vòng không chạy chồng nhau.
  - Lỗi không rõ loại được coi là lỗi tạm. `ALREADY_EXISTS` (xung đột `dedupeKey`) là lỗi vĩnh viễn.
- **Commerce:**
  - Ghi outbox qua `customerNotificationOutbox(tx)` ngay trong giao dịch của repository hoặc delegate đang mở; use case không còn gọi notifier.
  - Các hàm dựng notice (`paymentSucceededNotice`…) quyết định có cần báo hay không.
  - Worker: `CustomerNotificationRelayWorker`.
  - Hàm gửi: `ExperienceCustomerNotificationSender`, ném lỗi thay vì nuốt lỗi.
- **Biết trước:** không tìm thấy claim (Operations trả 503) bị tính là lỗi tạm, thử đủ 10 lần mới `FAILED`.
- **SQL theo dõi:**
  - Dòng treo: `SELECT count(*) FROM ordering.notification_outbox WHERE status='PENDING' AND next_attempt_at < now() - interval '10 minutes'`
  - Dòng thất bại: `... WHERE status='FAILED'`
