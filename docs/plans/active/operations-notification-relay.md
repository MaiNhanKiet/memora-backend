# Plan F · Worker thông báo của Operations dùng helper outbox chung

## 1. Thông tin

- Domain: `fulfillment` (Operations), helper `libs/common/src/outbox/outbox-relay.ts` (Plan E).
- Trạng thái: **Kiệt chốt làm (10/12/2026), plan riêng; chưa duyệt chi tiết, chưa triển khai.**
- Mục tiêu: worker `PickupNotificationWorker` (đọc `fulfillment_events`, gọi Experience và các việc nền giao/nhận) dùng chung cơ chế vận hành với Commerce. Bảng `fulfillment_events` **giữ nguyên vai trò**: vừa là nhật ký nghiệp vụ, vừa là hàng chờ việc nền.

## 2. Hiện trạng (rà code 10/12)

- `pickup-notification.worker.ts`:
  - Cứ 60 giây gọi `claimDue(now, retryAt = now + 5 phút)`, rồi `process(job)` từng dòng.
  - Lỗi thì chỉ log "will be retried"; dòng tự hiện lại sau 5 phút (khoá thuê).
- **Thử lại vô hạn**, mỗi 5 phút, không có số lần thử, không có trạng thái `FAILED`, không lưu lỗi cuối. Một dòng lỗi vĩnh viễn (dữ liệu hỏng) sẽ chạy lại mãi.
- Port `PickupNotificationRepository`: `claimDue`, `defer(event, dueAt)`, `finish(event, now)` và các hàm đọc nghiệp vụ.
- Các loại việc (`eventType`) gồm email khách, nhắc D-3/D-1, nhắc nhận tại Store, thông báo shipper, tính lại ETA, thông báo sản xuất và claim (xem `pickup-notification.repository.ts`).

## 3. Việc dự kiến

| # | Việc |
|---|---|
| F-1 | Cài đặt `OutboxRelayStore` cho `fulfillment_events`: `claimDue` dùng lại SQL hiện có, `markSent` → `finish`, `markRetry` → `defer` theo lịch giãn của helper, `markFailed` → trạng thái kết thúc mới. |
| F-2 | **Migration** `fulfillment_events`: thêm `attempts int default 0`, `last_error text`, và cách đánh dấu thất bại (cột trạng thái hoặc mốc `failed_at`). Chỉ áp cho các dòng việc nền; dòng nhật ký nghiệp vụ không đổi. |
| F-3 | Thay vòng lặp trong `PickupNotificationWorker` bằng `OutboxRelay` (bật/tắt theo module, không chạy chồng, lô kế tiếp ngay khi lô đầy). |
| F-4 | Phân loại lỗi: gRPC tạm (Experience, Commerce, OSRM) thì thử lại; dữ liệu hỏng thì `FAILED` ngay. |
| F-5 | Test: giữ nguyên hành vi từng `eventType` (hoãn theo lịch nghiệp vụ như nhắc D-1 vẫn dùng `defer` với thời điểm nghiệp vụ, không tính là một lần thử); thử lại có giới hạn; `FAILED` có log cảnh báo. |

## 4. Cần chốt trước khi làm

- [ ] Số lần thử và lịch giãn: dùng chung với Commerce (10 lần, 30 giây gấp đôi, trần 1 giờ) hay giữ 5 phút đều.
- [ ] Có dọn dòng việc nền đã xong không. Lưu ý: nhiều dòng là **nhật ký nghiệp vụ** (biên nhận hoàn kiện, `PAID_IN_TIME`…) và **không được xoá**.
- [ ] Phân biệt "hoãn theo lịch nghiệp vụ" (nhắc trước ngày giao) với "thử lại vì lỗi".

## 5. Rủi ro

- Đụng luồng giao/nhận đang chạy ổn (D-1/D-3, nhắc nhận, ETA). Cần test hồi quy đủ các `eventType` trước khi release.
- Cần một migration Operations.

## 6. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Lập plan | Kiệt chốt làm plan riêng (A-4a) | Chat |
